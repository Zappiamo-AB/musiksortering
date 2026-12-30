"""`make tofuversion` kräver OpenTofu 1.13.13 eller nyare i PATH (T057, R13 punkt 1).

Den lägsta versionen gäller, som för Python i R9 punkt 9 (ägarens beslut "Lägsta version").
Målet är ett skydd, och proven försöker göra det förbjudna: köra målet utan `tofu` i PATH, med
en `tofu` som är äldre än 1.13.13 och med en versionsrad som inte är OpenTofus. Alla ska
misslyckas med ett fel som nämner 1.13.13. Med 1.13.13 eller nyare ska målet lyckas.

Den lägsta versionen står på tre ställen som höjs samtidigt: `TOFUVERSION` i `Makefile`,
`required_version` i varje rotmoduls `versions.tf` (som `>= 1.13.13`) och `tofu_version` i
`ci.yml`. Proven läser filerna och kontrollerar att alla har samma version.

Proven kör målet i en tillfällig katalog med en kopia av `Makefile` och PATH satt till en
katalog med en påhittad `tofu` (eller ingen alls), följd av `/usr/bin:/bin`. Den påhittade
`tofu` skriver bara en versionsrad.
"""

import re
import shutil
import subprocess
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
VERSIONEN = "1.13.13"
# Katalogerna direkt under infra/ som har .tf-filer, som INFRAMODULER i Makefile.
ROTMODULERNA = sorted({fil.parent.name for fil in REPOT.glob("infra/*/*.tf")})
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


@pytest.mark.parametrize(
    "rad",
    [
        "OpenTofu v1.0.0",
        "OpenTofu v1.13.12",
        "OpenTofu v1.12.99",
        "Terraform v1.13.13",
    ],
)
def test_make_tofuversion_misslyckas_nar_tofu_ar_aldre_eller_inte_opentofu(
    tmp_path: Path, rad: str
) -> None:
    _projekt(tmp_path)
    _falsk_tofu(tmp_path, rad)
    _misslyckas_med_versionen(_make_tofuversion(tmp_path))


@pytest.mark.parametrize(
    "rad",
    [
        "OpenTofu v1.13.13",
        "OpenTofu v1.13.14",
        "OpenTofu v1.13.130",
        "OpenTofu v1.14.0",
        "OpenTofu v2.0.0",
    ],
)
def test_make_tofuversion_lyckas_med_opentofu_1_13_13_eller_nyare(tmp_path: Path, rad: str) -> None:
    _projekt(tmp_path)
    _falsk_tofu(tmp_path, rad)
    svar = _make_tofuversion(tmp_path)
    assert svar.returncode == 0, svar.stdout + svar.stderr


def _versionerna(fil: str, monster: str) -> set[str]:
    """Värdena på raderna för OpenTofus version i filen."""
    assert (REPOT / fil).is_file(), f"{fil} saknas"
    varden = re.findall(monster, (REPOT / fil).read_text(encoding="utf-8"), re.MULTILINE)
    assert varden, f"{fil} saknar raden för OpenTofus version"
    return set(varden)


@pytest.mark.parametrize(
    ("fil", "monster"),
    [
        ("Makefile", r"^TOFUVERSION := (.+)$"),
        (".github/workflows/ci.yml", r"^\s*tofu_version: (.+)$"),
    ],
)
def test_samma_lagsta_tofuversion_star_i_makefile_och_ci(fil: str, monster: str) -> None:
    assert _versionerna(fil, monster) == {VERSIONEN}


def test_infra_har_rotmoduler() -> None:
    """Utan rotmoduler skulle provet nedan vara grönt utan att läsa någon fil."""
    assert ROTMODULERNA


@pytest.mark.parametrize("modul", ROTMODULERNA)
def test_varje_rotmodul_kraver_samma_lagsta_tofuversion(modul: str) -> None:
    versionerna = _versionerna(f"infra/{modul}/versions.tf", r"^\s*required_version\s*=\s*(.+)$")
    assert versionerna == {f'">= {VERSIONEN}"'}
