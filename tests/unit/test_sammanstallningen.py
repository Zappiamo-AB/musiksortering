"""`make sammanstallning MILJO=…` läser körningarnas sammanställning (T095, R19 punkt 2 i
002-sortering).

Målet kör `gcloud logging read` på ägarens maskin. Proven kör det i en tillfällig katalog med en
kopia av `Makefile` och en påhittad `gcloud` först i PATH, som antecknar sina argument. Inget prov
når molnet.

Projektet läses ur den lokala `infra/ci/<miljö>.tfvars`. Miljövariabeln `GCP_PROJEKT` och
`infra/sortering/<miljö>.tfvars` har andra påhittade projekt i proven, så att ett mål som läser fel
källa fallerar.
"""

from __future__ import annotations

import itertools
import re
import shutil
import subprocess
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
MILJOERNA = ("test", "prod")
FILTRET = re.compile(r'jsonPayload\.logg\s*=\s*"?sammanstallning"?')
# Sekunder. Målet kör bara den påhittade gcloud.
MALETS_GRANS = 30

# Ett argument per rad, så att filtret med sina blanksteg förblir ett argument. Utan --format
# skriver gcloud ut hela posten, och dess logName innehåller projektets id.
FALSK_GCLOUD = """#!/bin/sh
printf '%s\\n' "$@" >> "@LOGGEN@"
case "$*" in
  *--format*) ;;
  *) echo "logName: $*" ;;
esac
"""


def _projektet(kallan: str, miljon: str) -> str:
    return f"pahittat-{kallan}-{miljon}"


def _tfvars(modul: str, miljon: str) -> str:
    return f"infra/{modul}/{miljon}.tfvars"


def _kopian(tmp_path: Path) -> Path:
    rot = tmp_path / "projekt"
    rot.mkdir()
    shutil.copy2(REPOT / "Makefile", rot / "Makefile")
    for modul, miljon in itertools.product(("ci", "sortering"), MILJOERNA):
        text = f'projekt = "{_projektet(modul, miljon)}"\nmiljo   = "{miljon}"\n'
        skriv(rot, _tfvars(modul, miljon), text)
    return rot


def _make_sammanstallning(
    rot: Path, *variabler: str
) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    """Svaret från make i kopian och argumenten som gcloud fick."""
    tmp_path = rot.parent
    loggen = skriv(tmp_path, "gcloud.log", "")
    falsk = FALSK_GCLOUD.replace("@LOGGEN@", str(loggen))
    skriv(tmp_path, "bin/gcloud", falsk).chmod(0o755)
    svar = subprocess.run(
        ["make", "sammanstallning", *variabler],
        cwd=rot,
        env={
            "PATH": f"{tmp_path / 'bin'}:/usr/bin:/bin",
            "HOME": str(tmp_path),
            "GCP_PROJEKT": _projektet("miljovariabeln", "test"),
        },
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )
    return svar, loggen.read_text(encoding="utf-8").splitlines()


@pytest.mark.parametrize("miljon", MILJOERNA)
def test_make_sammanstallning_laser_sammanstallningen_i_projektet_ur_infra_ci(
    tmp_path: Path, miljon: str
) -> None:
    svar, argumenten = _make_sammanstallning(_kopian(tmp_path), f"MILJO={miljon}")
    assert svar.returncode == 0, svar.stderr
    assert argumenten[:2] == ["logging", "read"]
    assert any(FILTRET.search(argumentet) for argumentet in argumenten), argumenten
    projektet = _projektet("ci", miljon)
    assert re.search(rf"^--project[=\n]{projektet}$", "\n".join(argumenten), re.MULTILINE)


@pytest.mark.parametrize("miljon", MILJOERNA)
def test_make_sammanstallning_skriver_inte_ut_projektets_id(tmp_path: Path, miljon: str) -> None:
    svar, argumenten = _make_sammanstallning(_kopian(tmp_path), f"MILJO={miljon}")
    assert argumenten, svar.stderr
    assert _projektet("ci", miljon) not in svar.stdout + svar.stderr


@pytest.mark.parametrize("miljon", MILJOERNA)
def test_make_sammanstallning_utan_tfvars_i_infra_ci_fallerar_innan_gcloud_kors(
    tmp_path: Path, miljon: str
) -> None:
    rot = _kopian(tmp_path)
    (rot / _tfvars("ci", miljon)).unlink()
    svar, argumenten = _make_sammanstallning(rot, f"MILJO={miljon}")
    assert svar.returncode != 0
    assert _tfvars("ci", miljon) in svar.stderr, svar.stderr
    assert argumenten == []


@pytest.mark.parametrize("miljon", MILJOERNA)
def test_make_sammanstallning_med_tomt_projekt_fallerar_innan_gcloud_kors(
    tmp_path: Path, miljon: str
) -> None:
    rot = _kopian(tmp_path)
    skriv(rot, _tfvars("ci", miljon), f'projekt = ""\nmiljo   = "{miljon}"\n')
    svar, argumenten = _make_sammanstallning(rot, f"MILJO={miljon}")
    assert svar.returncode != 0
    assert _tfvars("ci", miljon) in svar.stderr, svar.stderr
    assert argumenten == []


@pytest.mark.parametrize("variabler", [(), ("MILJO=",), ("MILJO=annan",)])
def test_make_sammanstallning_utan_test_eller_prod_fallerar_innan_gcloud_kors(
    tmp_path: Path, variabler: tuple[str, ...]
) -> None:
    svar, argumenten = _make_sammanstallning(_kopian(tmp_path), *variabler)
    assert svar.returncode != 0
    assert "MILJO" in svar.stderr, svar.stderr
    assert argumenten == []
