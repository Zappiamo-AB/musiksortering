"""Jobbet `roktest` i `.github/workflows/driftsatt.yml` och `make rok` (T159, T065, T082).

Kraven står i R23 punkt 3–5, 7 och 8 i spec 001 och i R24 punkt 8 och 12 i spec 002. Det som
jobbet har gemensamt med `test` och `prod` (miljön, ordningen, `id-token: write`, maskeringen och
utcheckningen) prövas i `test_driftsattning.py`. Här prövas det som är eget: paketen före
inloggningarna, två korta tokens med var sitt scope (Drive, och Cloud Run med Cloud Logging) som
bara röktestets steg får, inga villkor som släpper förbi prod och beviset som artefakt.

`make rok` körs alltid utan ett av värdena, så att inget prov anropar Drive eller molnet.
"""

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml

REPOT = Path(__file__).resolve().parents[2]
DRIFTSATT = REPOT / ".github/workflows/driftsatt.yml"
AUTH = "google-github-actions/auth@"
ARTEFAKTEN = "actions/upload-artifact@"
KOMMANDOT = "make rok"
BEVISET = "roktest.json"
# Miljövariabeln för varje inloggnings token, och det enda scopet som den har.
SCOPEN = {
    "DRIVE_TOKEN": "https://www.googleapis.com/auth/drive",
    "MOLN_TOKEN": "https://www.googleapis.com/auth/cloud-platform",
}
# 10 minuter, och inga uppgifter i en fil eller i miljövariabler (R23 punkt 4, R24 punkt 8).
TOKENINSTALLNINGARNA = {
    "token_format": "access_token",
    "access_token_lifetime": "600s",
    "create_credentials_file": "false",
    "export_environment_variables": "false",
}
UNDANTAGEN = {"if", "continue-on-error"}
VARDENA = {
    "DRIVE_TOKEN": "pahittad-token",
    "DELAD_ENHET": "pahittad-enhet",
    "MOLN_TOKEN": "pahittad-molntoken",
    "GCP_PROJEKT": "pahittat-projekt",
}
PROVETS_GRANS = 60  # sekunder


def _jobben() -> dict[str, dict[str, Any]]:
    return yaml.safe_load(DRIFTSATT.read_text(encoding="utf-8"))["jobs"]


def _roktestjobbet() -> dict[str, Any]:
    jobben = _jobben()
    assert "roktest" in jobben, "driftsatt.yml saknar jobbet roktest (R23 punkt 3)"
    return jobben["roktest"]


def _platserna(nyckel: str, borjan: str) -> list[int]:
    """Platserna för stegen i jobbet där nyckeln börjar med texten."""
    stegen = _roktestjobbet()["steps"]
    return [i for i, steg in enumerate(stegen) if str(steg.get(nyckel, "")).startswith(borjan)]


def _platsen(nyckel: str, borjan: str) -> int:
    platserna = _platserna(nyckel, borjan)
    assert len(platserna) == 1, f"{len(platserna)} steg har {nyckel}: {borjan}"
    return platserna[0]


def _steget(nyckel: str, borjan: str) -> dict[str, Any]:
    return _roktestjobbet()["steps"][_platsen(nyckel, borjan)]


def _inloggningarna() -> list[dict[str, Any]]:
    return [_roktestjobbet()["steps"][plats] for plats in _platserna("uses", AUTH)]


def _inloggningen(scopet: str) -> dict[str, Any]:
    """Den enda inloggningen vars token har just det scopet och inget annat."""
    traffar = [
        steg
        for steg in _inloggningarna()
        if str(steg.get("with", {}).get("access_token_scopes")).strip() == scopet
    ]
    assert len(traffar) == 1, f"{len(traffar)} inloggningar har bara scopet {scopet}"
    return traffar[0]


def _utan_blanksteg(uttrycket: Any) -> str:
    return re.sub(r"\s", "", str(uttrycket))


def _make(*argument: str, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    """Kör make utan röktestets variabler i miljön, utom dem som provet ger."""
    rensad = {namn: varde for namn, varde in os.environ.items() if namn not in VARDENA}
    return subprocess.run(
        ["make", *argument],
        cwd=REPOT,
        env={**rensad, **(env or {})},
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=PROVETS_GRANS,
        check=False,
    )


# --- Jobbet i driftsatt.yml ------------------------------------------------------------------


def test_roktestets_steg_kor_bara_make_rok() -> None:
    assert _steget("run", KOMMANDOT)["run"].strip() == KOMMANDOT


def test_paketen_installeras_fore_inloggningarna_och_roktestet_kors_efter() -> None:
    inloggningarna = _platserna("uses", AUTH)
    ordningen = [_platsen("run", "npm ci"), *inloggningarna, _platsen("run", KOMMANDOT)]
    assert inloggningarna, "jobbet loggar inte in"
    assert ordningen == sorted(ordningen), "ordningen ska vara npm ci, inloggningarna, make rok"


def test_paketen_installeras_utan_att_kora_deras_installationsskript() -> None:
    kommandot = _steget("run", "npm ci")["run"].strip()
    assert kommandot == "npm ci --ignore-scripts", f"steget kör {kommandot} (R23 punkt 4)"


def test_drive_och_molnet_har_var_sin_inloggning() -> None:
    scopen = [steg.get("with", {}).get("access_token_scopes") for steg in _inloggningarna()]
    assert sorted(map(str, scopen)) == sorted(SCOPEN.values()), "R24 punkt 8"


@pytest.mark.parametrize("scopet", SCOPEN.values(), ids=SCOPEN.keys())
def test_inloggningen_ger_en_kort_token_med_ett_scope_och_ingen_fil(scopet: str) -> None:
    givna = _inloggningen(scopet).get("with", {})
    varden = {namn: str(givna.get(namn)) for namn in TOKENINSTALLNINGARNA}
    varden = {namn: v.lower() if v in ("True", "False") else v for namn, v in varden.items()}
    assert varden == TOKENINSTALLNINGARNA


@pytest.mark.parametrize("scopet", SCOPEN.values(), ids=SCOPEN.keys())
def test_bara_roktestets_steg_far_token(scopet: str) -> None:
    jobbet = _roktestjobbet()
    utdata = f"steps.{_inloggningen(scopet).get('id')}.outputs"
    med_token = [steg for steg in jobbet["steps"] if utdata in json.dumps(steg)]
    utanfor_stegen = {namn: varde for namn, varde in jobbet.items() if namn != "steps"}
    assert med_token == [_steget("run", KOMMANDOT)], "fel steg läser inloggningens utdata"
    assert utdata not in json.dumps(utanfor_stegen), "token ges till hela jobbet"


def test_roktestets_steg_far_tokens_enhetens_id_och_projektet_i_env() -> None:
    env = {**_roktestjobbet().get("env", {}), **_steget("run", KOMMANDOT).get("env", {})}
    ratt = {
        "DELAD_ENHET": "${{secrets.DELAD_ENHET}}",
        "GCP_PROJEKT": "${{secrets.GCP_PROJEKT}}",
        **{
            namn: f"${{{{steps.{_inloggningen(scopet).get('id')}.outputs.access_token}}}}"
            for namn, scopet in SCOPEN.items()
        },
    }
    # Bara namnen skrivs ut: ett värde i klartext ska inte hamna i den publika loggen från CI.
    fel = [namn for namn, uttrycket in ratt.items() if _utan_blanksteg(env.get(namn)) != uttrycket]
    assert not fel, f"steget läser inte {fel} ur rätt källa (R23 punkt 4 och 5, R24 punkt 8)"


@pytest.mark.parametrize("jobbet", ["test", "roktest", "prod"])
def test_inget_villkor_pa_jobben_slapper_fram_prod_efter_ett_rott_roktest(jobbet: str) -> None:
    undantagen = UNDANTAGEN & set(_jobben().get(jobbet, {}))
    assert _roktestjobbet() and not undantagen, f"jobbet {jobbet} har {undantagen}"


def test_inget_steg_till_och_med_roktestet_hoppas_over_eller_far_fallera() -> None:
    stegen = _roktestjobbet()["steps"][: _platsen("run", KOMMANDOT) + 1]
    med_undantag = [steg for steg in stegen if UNDANTAGEN & set(steg)]
    assert not med_undantag, f"{len(med_undantag)} steg har if eller continue-on-error"


def test_bara_beviset_sparas_som_artefakt_ocksa_nar_roktestet_ar_rott() -> None:
    steget = _steget("uses", ARTEFAKTEN)
    assert steget.get("with", {}).get("path") == BEVISET, steget
    assert _platsen("uses", ARTEFAKTEN) > _platsen("run", KOMMANDOT)
    assert re.search(r"always\(\)|!\s*cancelled\(\)", str(steget.get("if"))), (
        "steget hoppas över efter ett rött röktest"
    )


# --- make rok --------------------------------------------------------------------------------


def test_make_rok_har_en_total_tidsgrans_pa_300_sekunder() -> None:
    svar = _make("-n", "rok")
    assert svar.returncode == 0, svar.stderr
    assert re.search(r"scripts/tidsgrans\.py 300 -- .*tests/rok", svar.stdout), svar.stdout


def test_make_check_kor_inte_roktestet() -> None:
    assert "tests/rok" in _make("-n", "rok").stdout, "make rok kör inte tests/rok"
    kontrollen = _make("-n", "check")
    assert kontrollen.returncode == 0, kontrollen.stderr
    assert "tests/rok" not in kontrollen.stdout


@pytest.mark.parametrize("satt_tom", [False, True], ids=["saknas", "tom"])
@pytest.mark.parametrize("saknad", VARDENA)
def test_make_rok_fallerar_utan_ett_av_vardena_och_visar_inga_varden(
    saknad: str, satt_tom: bool
) -> None:
    env = {namn: varde for namn, varde in VARDENA.items() if namn != saknad}
    svar = _make("rok", env={**env, saknad: ""} if satt_tom else env)
    utskriften = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskriften
    assert f"Miljövariabeln {saknad} saknas eller är tom" in utskriften, utskriften
    assert not [namn for namn, varde in VARDENA.items() if varde in utskriften], "ett värde syns"
