"""Villkoret som hoppar över nono-proven i nono (R9 punkt 11), i `tests/hjalp/nono_i_nono.py`.

Proven hoppas över bara när både `NONO_CAP_FILE` är satt och kärnan säger att processen är i en
sandlåda. Annars skulle en satt variabel räcka för att slippa proven av skydden.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

HJALPEN = Path(__file__).resolve().parents[1] / "hjalp"
sys.path.insert(0, str(HJALPEN))

from nono_i_nono import kors_i_nono
from nonosandlada import KRAVER_NONO, NONO, TOLKEN, Sandlada

SATT = {"NONO_CAP_FILE": "/finns/inte"}
# Villkoret som ett eget program, eftersom sandlådan inte når repot.
PROGRAMMET = (HJALPEN / "nono_i_nono.py").read_text(encoding="utf-8") + "\nprint(kors_i_nono())\n"


@pytest.mark.parametrize(
    ("miljo", "karnan", "vantat"),
    [
        (SATT, True, True),
        (SATT, False, False),
        ({}, True, False),
        ({}, False, False),
    ],
    ids=["bada", "bara-variabeln", "bara-karnan", "ingen"],
)
def test_nono_proven_hoppas_over_bara_nar_bade_variabeln_och_karnan_sager_nono(
    miljo: dict[str, str], karnan: bool, vantat: bool
) -> None:
    assert kors_i_nono(miljo, lambda: karnan) is vantat


def _nono_vagrar_att_starta(katalog: Path) -> bool:
    """Kärnans svar på ett annat sätt: nono finns men går inte att starta från en sandlåda."""
    if NONO is None or sys.platform != "darwin":
        return False
    svar = subprocess.run(
        (NONO, "run", "-s", "--allow-cwd", "--", "/usr/bin/true"),
        cwd=katalog,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    return svar.returncode != 0 and "Operation not permitted" in svar.stdout + svar.stderr


def test_en_satt_variabel_racker_inte_i_en_riktig_process(tmp_path: Path) -> None:
    """Provet hoppas aldrig över. I en session svarar villkoret ja, och där vägrar också nono."""
    svar = subprocess.run(
        (sys.executable, "-c", PROGRAMMET),
        env={**os.environ, **SATT},
        capture_output=True,
        text=True,
        timeout=60,
        check=True,
    )
    assert svar.stdout.strip() == str(_nono_vagrar_att_starta(tmp_path))


@pytest.fixture
def sandlada(tmp_path: Path) -> Sandlada:
    """En sandlåda med bara basprofilen, eftersom provet gäller nono och inte sessionens profil."""
    profilen = tmp_path / "profil.json"
    profilen.write_text('{"meta": {"name": "prov"}, "extends": "python-dev"}', encoding="utf-8")
    return Sandlada(worktree=tmp_path, hem=tmp_path, profil=profilen)


class TestIRiktigNono:
    pytestmark = KRAVER_NONO

    def test_villkoret_svarar_ja_i_en_riktig_sandlada(self, sandlada: Sandlada) -> None:
        svar = sandlada.kor_python(PROGRAMMET)
        assert svar.stdout == "True\n", svar.stderr

    def test_karnans_svar_racker_inte_i_en_riktig_sandlada(self, sandlada: Sandlada) -> None:
        utan_variabeln = ("/usr/bin/env", "-u", "NONO_CAP_FILE", TOLKEN, "-E", "-s")
        svar = sandlada.kor(*utan_variabeln, "-c", PROGRAMMET)
        assert svar.stdout == "False\n", svar.stderr
