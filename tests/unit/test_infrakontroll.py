"""`make infrakontroll` faller på en felformaterad fil under `infra/` (T055, T057, R13 punkt 7).

Provet kör målet i en tillfällig kopia av projektet: repots filer som git känner till eller
inte ignorerar, utom `tests/` och `node_modules/`, och proven i `tests/infra/`. Kopian får en
`.tf`-fil som `tofu fmt` skulle ändra. Målet ska då misslyckas och nämna filen. Finns
`infra/fakturering/.terraform` i repot länkas den in, så att inget behöver hämtas.

Provet förutsätter att `tofu` finns i PATH.

Proven för `infra/<modul>` ligger i `tests/infra/<modul>`, och `make infrakontroll` kör dem bara
när `infra/<modul>` har `.tf`-filer. Ett prov kontrollerar att målet kör varje katalog under
`tests/infra/`, så att prov för en rotmodul som saknas inte hoppas över utan att det syns (T146).
"""

import shutil
import subprocess
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Målet ska stanna redan vid formateringen.
MALETS_GRANS = 120
FELFORMATERAD = "infra/fakturering/felformaterad.tf"
FELFORMATERAD_TEXT = 'locals {\n  namn="felformaterad"\n}\n'
INITIERAD = "infra/fakturering/.terraform"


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


def _kopiera_filerna(kopia: Path) -> None:
    for fil in _projektets_filer():
        if (REPOT / fil).is_file():
            (kopia / fil).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPOT / fil, kopia / fil)


def _kopiera_infraproven(kopia: Path) -> None:
    shutil.copytree(REPOT / "tests/infra", kopia / "tests/infra")


def _lanka_initieringen(kopia: Path) -> None:
    """Länkar in modulens `.terraform` från repot, om den finns."""
    if (REPOT / INITIERAD).is_dir():
        (kopia / INITIERAD).symlink_to(REPOT / INITIERAD, target_is_directory=True)


def _projekt_med_felformaterad_fil(kopia: Path) -> None:
    _kopiera_filerna(kopia)
    _kopiera_infraproven(kopia)
    _lanka_initieringen(kopia)
    skriv(kopia, FELFORMATERAD, FELFORMATERAD_TEXT)


def _make(kopia: Path, mal: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", mal],
        cwd=kopia,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )


def test_make_infrakontroll_faller_pa_en_felformaterad_fil_under_infra(tmp_path: Path) -> None:
    _projekt_med_felformaterad_fil(tmp_path)
    svar = _make(tmp_path, "infrakontroll")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert "felformaterad.tf" in utskrift, utskrift


def _torrkorning(mal: str) -> list[str]:
    """Kommandona som `make -n` skriver för målet i repot."""
    svar = subprocess.run(
        ["make", "-n", mal],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return svar.stdout.splitlines()


def test_make_check_kor_infrakontroll() -> None:
    infrakontroll = _torrkorning("infrakontroll")
    check = _torrkorning("check")
    saknas = [rad for rad in infrakontroll if rad not in check]
    assert not saknas, f"make check kör inte {saknas}"


def _infraproven() -> list[str]:
    """Katalogerna under `tests/infra/` som har prov för `tofu test`."""
    kataloger = {fil.parent for fil in (REPOT / "tests/infra").glob("*/*.tftest.hcl")}
    return sorted(katalog.name for katalog in kataloger)


@pytest.mark.parametrize("modul", _infraproven())
def test_make_infrakontroll_kor_proven_i_varje_katalog_under_tests_infra(modul: str) -> None:
    kommandona = "\n".join(_torrkorning("infrakontroll"))
    assert f"-test-directory=../../tests/infra/{modul}" in kommandona, (
        f"make infrakontroll kör inte proven i tests/infra/{modul}: "
        f"infra/{modul} saknas eller har inga .tf-filer (R13 punkt 7)"
    )
