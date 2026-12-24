"""`make pythonlint` lintar repots Python-filer med ruff, och `make check` kör målet på samma
villkor som `pythonprov` (T022, R9 punkt 8).

Proven av linten kör `make pythonlint` i en tillfällig kopia av projektet. Kopian har repots
filer utom `tests/` och `node_modules/`, och en påhittad Python-fil. Proven av `make check`
läser bara vilka kommandon målet skulle köra (`make -n`).

Proven förutsätter:

- målet `pythonlint` i `Makefile`, som kör ruff med ruffs standardregler och radlängd 100,
- att repots egna Python-filer saknar fynd (T024), så att kopian är grön utan felet.
"""

import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Marginal för att uv första gången hämtar ruff.
LINTENS_GRANS = 300

RAD_MED_100_TECKEN = 'TEXT = "' + "x" * 91 + '"'
RAD_MED_101_TECKEN = 'TEXT = "' + "x" * 92 + '"'


@dataclass(frozen=True)
class Fel:
    """En påhittad Python-fil med ett fel: filen, innehållet och regeln ruff ska nämna."""

    fil: str
    text: str
    regel: str


OANVAND_IMPORT_I_SKRIPTEN = Fel("scripts/lintfel.py", "import os\n", "F401")
OANVAND_IMPORT_I_PROVEN = Fel("tests/unit/lintfel.py", "import os\n", "F401")
LANG_RAD = Fel("scripts/lang_rad.py", RAD_MED_101_TECKEN + "\n", "E501")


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


def _make(katalog: Path, *argument: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", *argument],
        cwd=katalog,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=LINTENS_GRANS,
    )


@pytest.mark.parametrize(
    "fel",
    [
        pytest.param(OANVAND_IMPORT_I_SKRIPTEN, id="lintfel i scripts"),
        pytest.param(OANVAND_IMPORT_I_PROVEN, id="lintfel i tests"),
        pytest.param(LANG_RAD, id="rad over 100 tecken"),
    ],
)
def test_make_pythonlint_blir_rod_vid_felet(tmp_path: Path, fel: Fel) -> None:
    assert len(RAD_MED_101_TECKEN) == 101
    _kopiera(tmp_path)
    skriv(tmp_path, fel.fil, fel.text)
    svar = _make(tmp_path, "pythonlint")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert fel.fil in utskrift, utskrift
    assert fel.regel in utskrift, utskrift


def test_make_pythonlint_ar_gron_utan_fel_och_med_en_rad_pa_100_tecken(tmp_path: Path) -> None:
    assert len(RAD_MED_100_TECKEN) == 100
    _kopiera(tmp_path)
    skriv(tmp_path, "scripts/utan_fel.py", RAD_MED_100_TECKEN + "\n")
    svar = _make(tmp_path, "pythonlint")
    assert svar.returncode == 0, svar.stdout + svar.stderr


def _kommandona(*argument: str) -> list[str]:
    """Raderna som `make -n` skulle köra, utan att köra dem."""
    svar = _make(REPOT, "-n", *argument)
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return [rad for rad in svar.stdout.splitlines() if rad.strip()]


def _check_kor_alla(mal: str, pythonprov: str) -> bool:
    kommandona_i_check = _kommandona("check", f"PYTHONPROV={pythonprov}")
    return all(kommando in kommandona_i_check for kommando in _kommandona(mal))


@pytest.mark.parametrize("pythonprov", ["ja", "nej"])
def test_make_check_kor_pythonlint_pa_samma_villkor_som_pythonprov(pythonprov: str) -> None:
    assert _check_kor_alla("pythonprov", pythonprov) == (pythonprov == "ja")
    assert _check_kor_alla("pythonlint", pythonprov) == (pythonprov == "ja")
