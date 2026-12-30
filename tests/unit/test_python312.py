"""Python 3.12 eller nyare för arbetssättets skript och hookar (T027, R9 punkt 9).

`make install` och `make check` kontrollerar först att `python3` först i PATH är 3.12 eller
nyare, och stannar annars med ett fel som nämner 3.12. Proven kör målen i en tillfällig kopia
av projektet (repots filer utom `tests/` och `node_modules/`) med påhittade program först i
PATH:

- `python3` säger att den är versionen provet anger. Den kör koden med provets egen tolk, men
  med `sys.version_info`, `sys.version` och `sys.hexversion` satta till den påhittade
  versionen. Den känner igen `--version`, `-V`, `-c`, `-m` och en skriptfil, och hoppar över
  flaggor som `-E` och `-s`.
- `npm`, `npx` och `uv` skriver sina argument i en logg och gör inget mer. Så syns det om
  målet gick vidare efter kontrollen, utan att något hämtas.

`ARBETARE=0` gör att kopian inte startar egna arbetare (R9 punkt 10).

`ruff.toml` lintar för samma version: `target-version = "py312"`.
"""

import shutil
import subprocess
import sys
import tomllib
from dataclasses import dataclass
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Målen stannar vid kontrollen eller kör bara de påhittade verktygen.
MALETS_GRANS = 120

FALSK_PYTHON = '''#!@TOLK@
"""Påhittad python3 som säger att den är @VERSION@."""
import os
import runpy
import sys
from collections import namedtuple

TEXT = "@VERSION@"
VERSION = tuple(int(del_) for del_ in TEXT.split("."))
FLAGGOR = ("-E", "-s", "-I", "-S", "-B", "-u", "-q")

with open(os.environ["FALSK_LOGG"], "a", encoding="utf-8") as logg:
    logg.write("python3 " + " ".join(sys.argv[1:]) + "\\n")

argument = sys.argv[1:]
while argument and argument[0] in FLAGGOR:
    argument.pop(0)
if argument[:1] in (["--version"], ["-V"]):
    print("Python " + TEXT)
    sys.exit(0)

Version = namedtuple("version_info", "major minor micro releaselevel serial")
sys.version_info = Version(*VERSION, "final", 0)
sys.version = TEXT + " (main, Dec 24 2026, 00:00:00) [Clang 17.0.0]"
sys.hexversion = (VERSION[0] << 24) | (VERSION[1] << 16) | (VERSION[2] << 8) | 0xF0

if argument[0] == "-c":
    sys.argv = ["-c", *argument[2:]]
    exec(compile(argument[1], "<string>", "exec"), {"__name__": "__main__"})
elif argument[0] == "-m":
    sys.argv = [argument[1], *argument[2:]]
    runpy.run_module(argument[1], run_name="__main__", alter_sys=True)
else:
    sys.argv = argument
    sys.path.insert(0, os.path.dirname(os.path.abspath(argument[0])))
    runpy.run_path(argument[0], run_name="__main__")
'''

FALSKT_VERKTYG = """#!/bin/sh
echo "verktyg $(basename "$0") $*" >>"${FALSK_LOGG}"
"""

VERKTYGEN = ("npm", "npx", "uv")


@dataclass(frozen=True)
class Projektet:
    """Kopian av projektet, katalogen med de påhittade programmen och deras logg."""

    rot: Path
    bin: Path
    logg: Path


def _projektets_filer() -> list[str]:
    """Repots filer som git känner till eller inte ignorerar, utom proven och paketen."""
    filer = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    return [fil for fil in filer if not fil.startswith(("tests/", "node_modules/"))]


def _kopiera(kopia: Path) -> None:
    for fil in _projektets_filer():
        if (REPOT / fil).is_file():
            (kopia / fil).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPOT / fil, kopia / fil)


def _skriv_programmet(katalog: Path, namn: str, text: str) -> None:
    skriv(katalog, namn, text).chmod(0o755)


def _falska_programmen(katalog: Path, version: str) -> None:
    python = FALSK_PYTHON.replace("@TOLK@", sys.executable).replace("@VERSION@", version)
    _skriv_programmet(katalog, "python3", python)
    for namn in VERKTYGEN:
        _skriv_programmet(katalog, namn, FALSKT_VERKTYG)


def _projekt_med_python(tmp_path: Path, version: str) -> Projektet:
    projektet = Projektet(rot=tmp_path / "projekt", bin=tmp_path / "bin", logg=tmp_path / "logg")
    _kopiera(projektet.rot)
    _falska_programmen(projektet.bin, version)
    return projektet


def _make(projektet: Projektet, mal: str) -> subprocess.CompletedProcess[str]:
    miljo = {
        "PATH": f"{projektet.bin}:/usr/bin:/bin",
        "HOME": str(projektet.rot.parent),
        "FALSK_LOGG": str(projektet.logg),
    }
    return subprocess.run(
        ["make", mal, "ARBETARE=0"],
        cwd=projektet.rot,
        env=miljo,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )


def _verktygen_som_kordes(projektet: Projektet) -> list[str]:
    if not projektet.logg.exists():
        return []
    raderna = projektet.logg.read_text(encoding="utf-8").splitlines()
    return [rad for rad in raderna if rad.startswith("verktyg ")]


@pytest.mark.parametrize("mal", ["install", "check"])
@pytest.mark.parametrize("version", ["3.9.6", "3.11.9"])
def test_make_stannar_med_ett_fel_om_3_12_nar_python3_ar_aldre(
    tmp_path: Path, mal: str, version: str
) -> None:
    """3.9.6 sorteras efter 3.12 som text, men är äldre."""
    projektet = _projekt_med_python(tmp_path, version)
    svar = _make(projektet, mal)
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert "3.12" in utskrift, utskrift
    assert not _verktygen_som_kordes(projektet), utskrift


@pytest.mark.parametrize("mal", ["install", "check"])
@pytest.mark.parametrize("version", ["3.12.0", "3.13.1"])
def test_make_gar_vidare_nar_python3_ar_3_12_eller_nyare(
    tmp_path: Path, mal: str, version: str
) -> None:
    projektet = _projekt_med_python(tmp_path, version)
    svar = _make(projektet, mal)
    assert _verktygen_som_kordes(projektet), svar.stdout + svar.stderr


def test_ruff_lintar_for_python_3_12() -> None:
    installningen = tomllib.loads((REPOT / "ruff.toml").read_text(encoding="utf-8"))
    assert installningen.get("target-version") == "py312"
