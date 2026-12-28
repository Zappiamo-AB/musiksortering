"""Containern för jobbet och stegen i CI som kör den och `make e2e` (T152, T153).

`Dockerfile` prövas som text mot R22 punkt 4 och kommandot i
`specs/002-sortering/contracts/jobbet.md`. Ägaren startar en provkörning med `--args=--prov`, och
argumenten i Cloud Run ersätter `CMD` men inte `ENTRYPOINT`. Kommandot måste därför stå i
`ENTRYPOINT`, utan argument i `CMD`.

Steget i `ci.yml` körs på riktigt med en påhittad `docker` först i PATH. Den skriver sina
argument i en fil och avslutar `docker run` med den slutkod som provet väljer. Då syns det att
steget fallerar när containern gör det, och att inget publiceras.

`dependabot.yml` bevakar basbilden med samma inställningar som `github-actions`.
"""

from __future__ import annotations

import json
import re
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
KOMMANDOT = ["node", "src/ingangar/jobb.ts"]
LAST_BASBILD = re.compile(r"node:24-slim@sha256:[0-9a-f]{64}")
# Paketfilerna som npm ci läser, och det som R22 punkt 4 säger att containern innehåller.
FAR_KOPIERAS = {"package.json", "package-lock.json", "src", "config/sortering"}
# Sekunder. Steget kör bara den påhittade docker.
STEGETS_GRANS = 30

FALSK_DOCKER = """#!/bin/sh
echo "$*" >> "@LOGGEN@"
if [ "$1" = run ]; then exit @SLUTKOD@; fi
"""

Steg = dict[str, Any]
Jobb = dict[str, Any]


# --- Dockerfile (R22 punkt 4) ----------------------------------------------------------


def _instruktionerna(namn: str) -> list[str]:
    """Argumenten till varje instruktion med namnet, med fortsatta rader ihopslagna."""
    fil = REPOT / "Dockerfile"
    assert fil.is_file(), "Dockerfile saknas (T063)"
    texten = re.sub(r"\\\n\s*", " ", fil.read_text(encoding="utf-8"))
    return re.findall(rf"^{namn}\s+(.+)$", texten, re.MULTILINE)


def _kallorna(kopieringen: str) -> list[str]:
    """Källorna i en `COPY <källa>... <mål>`, utan flaggor och inledande och avslutande `/`."""
    orden = [ordet for ordet in kopieringen.split() if not ordet.startswith("--")]
    return [ordet.removeprefix("./").rstrip("/") for ordet in orden[:-1]]


def test_basbilden_ar_node_24_slim_last_med_digest() -> None:
    basbilderna = _instruktionerna("FROM")
    assert basbilderna, "Dockerfile saknar FROM"
    olasta = [bild for bild in basbilderna if not LAST_BASBILD.match(bild)]
    assert olasta == []


def test_containern_installerar_de_lasta_paketen_utan_utvecklingsberoenden() -> None:
    installationerna = [rad for rad in _instruktionerna("RUN") if "npm" in rad]
    assert installationerna, "Dockerfile installerar inga paket"
    assert all("npm ci --omit=dev" in rad for rad in installationerna), installationerna


def test_containern_innehaller_src_och_inget_utover_det_som_jobbet_behover() -> None:
    fran_repot = [rad for rad in _instruktionerna("COPY") if "--from=" not in rad]
    kallorna = {kalla for rad in fran_repot for kalla in _kallorna(rad)}
    assert "src" in kallorna
    assert kallorna <= FAR_KOPIERAS


def test_containern_kor_kommandot_sa_att_prov_gar_att_lagga_till() -> None:
    assert [json.loads(rad) for rad in _instruktionerna("ENTRYPOINT")] == [KOMMANDOT]
    assert _instruktionerna("CMD") in ([], ["[]"])


def test_containern_kor_som_anvandaren_node_utan_root() -> None:
    assert _instruktionerna("USER")[-1:] == ["node"]


# --- Basbilden i dependabot.yml (T152) ---------------------------------------------------


def _bevakningen(ekosystemet: str) -> dict[str, Any]:
    """Den enda bevakningen av ekosystemet i `.github/dependabot.yml`."""
    installningen = yaml.safe_load((REPOT / ".github/dependabot.yml").read_text(encoding="utf-8"))
    traffar = [b for b in installningen["updates"] if b["package-ecosystem"] == ekosystemet]
    assert len(traffar) == 1, f"dependabot.yml har {len(traffar)} bevakningar av {ekosystemet}"
    return traffar[0]


def test_dependabot_bevakar_basbilden_med_samma_vantetid_och_sparr_som_github_actions() -> None:
    basbilden = _bevakningen("docker")
    assert basbilden["directory"] == "/"
    assert basbilden["schedule"]["interval"] == "weekly"
    assert basbilden["cooldown"] == {"default-days": 7}
    assert basbilden["ignore"] == _bevakningen("github-actions")["ignore"]


# --- Steget i ci.yml som bygger och kör containern (T152) --------------------------------


def _ci() -> dict[str, Any]:
    flodet: dict[str, Any] = yaml.safe_load(
        (REPOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
    )
    return flodet


def _kommandona(steget: Steg) -> str:
    return str(steget.get("run", ""))


def _containerns_jobb_och_steg() -> tuple[Jobb, Steg]:
    """Jobbet och det enda steget som bygger och kör containern."""
    traffar = [
        (jobbet, steget)
        for jobbet in _ci()["jobs"].values()
        for steget in jobbet["steps"]
        if "docker" in _kommandona(steget)
    ]
    assert len(traffar) == 1, f"{len(traffar)} steg i ci.yml kör docker, det ska vara ett (T152)"
    return traffar[0]


def _kor_steget(tmp_path: Path, slutkod: int) -> tuple[int, list[str]]:
    """Stegets slutkod och argumenten i varje anrop av docker, när containern ger slutkoden."""
    _, steget = _containerns_jobb_och_steg()
    loggen = skriv(tmp_path, "docker.log", "")
    falsk = FALSK_DOCKER.replace("@LOGGEN@", str(loggen)).replace("@SLUTKOD@", str(slutkod))
    skriv(tmp_path, "bin/docker", falsk).chmod(0o755)
    skript = skriv(tmp_path, "steget.sh", re.sub(r"\$\{\{.*?\}\}", "uttryck", _kommandona(steget)))
    svar = subprocess.run(
        ["bash", "-e", str(skript)],
        cwd=REPOT,
        env={"PATH": f"{tmp_path / 'bin'}:/usr/bin:/bin", "GITHUB_SHA": "0" * 40},
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=STEGETS_GRANS,
    )
    return svar.returncode, loggen.read_text(encoding="utf-8").splitlines()


def test_ci_bygger_containern_och_kor_den(tmp_path: Path) -> None:
    slutkoden, anropen = _kor_steget(tmp_path, slutkod=0)
    assert slutkoden == 0
    assert [anropet.split()[0] for anropet in anropen] == ["build", "run"]


@pytest.mark.parametrize("slutkod", [1, 137])
def test_ci_steget_fallerar_nar_containerns_slutkod_inte_ar_0(tmp_path: Path, slutkod: int) -> None:
    stegets_slutkod, _ = _kor_steget(tmp_path, slutkod)
    _, steget = _containerns_jobb_och_steg()
    assert stegets_slutkod != 0
    assert "continue-on-error" not in steget


def test_ci_jobbet_med_containern_har_bara_lasratt() -> None:
    jobbet, _ = _containerns_jobb_och_steg()
    assert jobbet.get("permissions", _ci()["permissions"]) == {"contents": "read"}


def test_ci_jobbet_med_containern_loggar_inte_in_och_publicerar_inget(tmp_path: Path) -> None:
    jobbet, _ = _containerns_jobb_och_steg()
    _, anropen = _kor_steget(tmp_path, slutkod=0)
    assert not re.search(r"\bpush\b|\blogin\b|type=registry", "\n".join(anropen))
    actions = " ".join(str(steget.get("uses", "")) for steget in jobbet["steps"])
    assert not re.search(r"login|auth|build-push", actions)
    assert "secrets." not in json.dumps(jobbet)


# --- make e2e i ci.yml (T153) ------------------------------------------------------------


def _platsen(stegen: list[Steg], kommandot: str) -> int:
    """Platsen för det första steget som kör kommandot."""
    platserna = [i for i, steget in enumerate(stegen) if kommandot in _kommandona(steget)]
    assert platserna, f"Inget steg i jobbet Projektets kontroller kör {kommandot}"
    return platserna[0]


def test_ci_kor_make_e2e_fore_matten_sa_att_e2e_tackningen_kommer_med() -> None:
    stegen = _ci()["jobs"]["projekt"]["steps"]
    e2e = _platsen(stegen, "make e2e")
    assert e2e < _platsen(stegen, "scripts/matt_insamling.py")
    assert "continue-on-error" not in stegen[e2e]
