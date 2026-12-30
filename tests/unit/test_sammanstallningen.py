"""`make sammanstallning MILJO=…` läser körningarnas sammanställning (T095, R19 punkt 2 i
002-sortering).

Målet kör `gcloud logging read` på ägarens maskin. Proven kör det i en tillfällig katalog med en
kopia av `Makefile` och en påhittad `gcloud` först i PATH, som bara antecknar sina argument. Inget
prov når molnet.

Specen säger inte varifrån målet får miljöns projekt. Kopian har därför samma påhittade projekt på
båda ställena som finns i dag: miljövariabeln `GCP_PROJEKT` (`quickstart.md`) och de lokala filerna
`infra/<modul>/<miljö>.tfvars`.
"""

from __future__ import annotations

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

# Ett argument per rad, så att filtret med sina blanksteg förblir ett argument.
FALSK_GCLOUD = """#!/bin/sh
printf '%s\\n' "$@" >> "@LOGGEN@"
"""


def _projektet(miljon: str) -> str:
    return f"pahittat-projekt-{miljon}"


def _kopian(tmp_path: Path) -> Path:
    rot = tmp_path / "projekt"
    rot.mkdir()
    shutil.copy2(REPOT / "Makefile", rot / "Makefile")
    for modul in ("ci", "sortering"):
        for miljon in MILJOERNA:
            text = f'projekt = "{_projektet(miljon)}"\nmiljo   = "{miljon}"\n'
            skriv(rot, f"infra/{modul}/{miljon}.tfvars", text)
    return rot


def _make_sammanstallning(
    tmp_path: Path, *variabler: str, projekt: str = ""
) -> tuple[subprocess.CompletedProcess[str], list[str]]:
    """Svaret från make och argumenten som gcloud fick."""
    loggen = skriv(tmp_path, "gcloud.log", "")
    falsk = FALSK_GCLOUD.replace("@LOGGEN@", str(loggen))
    skriv(tmp_path, "bin/gcloud", falsk).chmod(0o755)
    svar = subprocess.run(
        ["make", "sammanstallning", *variabler],
        cwd=_kopian(tmp_path),
        env={
            "PATH": f"{tmp_path / 'bin'}:/usr/bin:/bin",
            "HOME": str(tmp_path),
            "GCP_PROJEKT": projekt,
        },
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )
    return svar, loggen.read_text(encoding="utf-8").splitlines()


@pytest.mark.parametrize("miljon", MILJOERNA)
def test_make_sammanstallning_laser_sammanstallningen_i_miljons_projekt(
    tmp_path: Path, miljon: str
) -> None:
    projektet = _projektet(miljon)
    svar, argumenten = _make_sammanstallning(tmp_path, f"MILJO={miljon}", projekt=projektet)
    assert svar.returncode == 0, svar.stderr
    assert argumenten[:2] == ["logging", "read"]
    assert any(FILTRET.search(argumentet) for argumentet in argumenten), argumenten
    assert re.search(rf"^--project[=\n]{projektet}$", "\n".join(argumenten), re.MULTILINE)


@pytest.mark.parametrize("variabler", [(), ("MILJO=",), ("MILJO=annan",)])
def test_make_sammanstallning_utan_test_eller_prod_fallerar_innan_gcloud_kors(
    tmp_path: Path, variabler: tuple[str, ...]
) -> None:
    svar, argumenten = _make_sammanstallning(tmp_path, *variabler, projekt=_projektet("test"))
    assert svar.returncode != 0
    assert "MILJO" in svar.stderr, svar.stderr
    assert argumenten == []
