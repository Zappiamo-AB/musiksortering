"""`make tofuversion` kräver OpenTofu 1.13.13 i PATH (T057, R13 punkt 1).

Målet är ett skydd, och proven försöker göra det förbjudna: köra målet utan `tofu` i PATH och
med en `tofu` av fel version. Båda ska misslyckas med ett fel som nämner 1.13.13. Med rätt
version ska målet lyckas.

Proven kör målet i en tillfällig katalog med en kopia av `Makefile` och PATH satt till en
katalog med en påhittad `tofu` (eller ingen alls), följd av `/usr/bin:/bin`. Den påhittade
`tofu` skriver bara en versionsrad.
"""

import shutil
import subprocess
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
VERSIONEN = "1.13.13"
# Sekunder. Målet kör bara den påhittade tofu.
MALETS_GRANS = 30

FALSK_TOFU = """#!/bin/sh
echo "@RAD@"
echo "on darwin_arm64"
"""


def _projekt(tmp_path: Path) -> Path:
    rot = tmp_path / "projekt"
    rot.mkdir()
    shutil.copy2(REPOT / "Makefile", rot / "Makefile")
    (tmp_path / "bin").mkdir()
    return rot


def _falsk_tofu(tmp_path: Path, rad: str) -> None:
    skriv(tmp_path, "bin/tofu", FALSK_TOFU.replace("@RAD@", rad)).chmod(0o755)


def _make_tofuversion(tmp_path: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", "tofuversion"],
        cwd=tmp_path / "projekt",
        env={"PATH": f"{tmp_path / 'bin'}:/usr/bin:/bin", "HOME": str(tmp_path)},
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )


def _misslyckas_med_versionen(svar: subprocess.CompletedProcess[str]) -> None:
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert VERSIONEN in utskrift, utskrift


def test_make_tofuversion_misslyckas_nar_tofu_saknas_i_path(tmp_path: Path) -> None:
    _projekt(tmp_path)
    _misslyckas_med_versionen(_make_tofuversion(tmp_path))


@pytest.mark.parametrize("rad", ["OpenTofu v1.0.0", "OpenTofu v1.13.12", "OpenTofu v1.13.130"])
def test_make_tofuversion_misslyckas_nar_tofu_har_fel_version(tmp_path: Path, rad: str) -> None:
    _projekt(tmp_path)
    _falsk_tofu(tmp_path, rad)
    _misslyckas_med_versionen(_make_tofuversion(tmp_path))


def test_make_tofuversion_lyckas_med_opentofu_1_13_13(tmp_path: Path) -> None:
    _projekt(tmp_path)
    _falsk_tofu(tmp_path, f"OpenTofu v{VERSIONEN}")
    svar = _make_tofuversion(tmp_path)
    assert svar.returncode == 0, svar.stdout + svar.stderr
