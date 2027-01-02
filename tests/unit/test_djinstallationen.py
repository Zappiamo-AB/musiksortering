"""`installera.sh` och ikonen på skrivbordet, installationen för DJ:arna (T237, R25 punkt 8).

Proven kör skriptet i en tillfällig hemkatalog, utan nät och med påhittade `curl`, `uv` och `uname`
(`tests/hjalp/djinstallationen.py`).
"""

import shutil
import sys
from collections.abc import Callable
from pathlib import Path

import pytest
import yaml

REPOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOT / "tests/hjalp"))

from djinstallationen import SKRIPTET, Macen, Natet, innehallet, skriv_programmen

MANUELL = "Musiksortering/Manuell hantering"
DRIVE = "Library/CloudStorage/GoogleDrive-dj@example.com"

SATTEN = pytest.mark.parametrize(
    "kor_skriptet",
    [
        pytest.param(Macen.kor_som_fil, id="som fil"),
        pytest.param(Macen.kor_genom_standard_in, id="genom standard in"),
    ],
)
MISSLYCKADE = pytest.mark.parametrize(
    "misslyckas",
    [
        pytest.param(Natet.saknas, id="inget nät"),
        pytest.param(Natet.bryts_halvvags, id="avbruten halvvägs"),
        pytest.param(Natet.svarar_med_en_webbsida, id="en webbsida i stället för arkivet"),
        pytest.param(Natet.saknar_programmet, id="arkivet saknar programmet"),
        pytest.param(Natet.saknar_lasningen, id="arkivet saknar uv.lock"),
    ],
)


@pytest.fixture(scope="module")
def programmen(tmp_path_factory: pytest.TempPathFactory) -> Path:
    katalogen = tmp_path_factory.mktemp("programmen").resolve()
    skriv_programmen(katalogen)
    return katalogen


@pytest.fixture
def macen_utan_uv(tmp_path: Path, programmen: Path) -> Macen:
    macen = Macen(tmp_path.resolve(), programmen)
    macen.forbered()
    assert shutil.which("uv", path=macen.miljon["PATH"]) is None, "det riktiga uv ligger i PATH"
    return macen


@pytest.fixture
def macen(macen_utan_uv: Macen) -> Macen:
    macen_utan_uv.lagg_uv_i_path()
    return macen_utan_uv


def _manuell_hantering(macen: Macen, enheterna: str = "Delade enheter") -> Path:
    mappen = macen.hem / DRIVE / enheterna / MANUELL
    mappen.mkdir(parents=True)
    return mappen


@SATTEN
def test_installationen_lagger_verktyget_och_ikonen_pa_plats(
    macen: Macen, kor_skriptet: Callable
) -> None:
    svar = kor_skriptet(macen)
    assert svar.returncode == 0, svar.stdout + svar.stderr
    assert macen.installerat() == innehallet("1")
    assert macen.ikonen.is_file()


def test_verktyget_hamtas_fran_main_pa_github(macen: Macen) -> None:
    macen.installera()
    [adressen] = macen.natet.hamtat()
    assert "github.com/Zappiamo-AB/musiksortering/" in adressen
    assert "main" in adressen


@SATTEN
def test_pa_nagot_annat_an_macos_skrivs_inget(macen: Macen, kor_skriptet: Callable) -> None:
    macen.byt_system("Linux")
    fore = macen.allt_i_hemmet()
    svar = kor_skriptet(macen)
    assert svar.returncode != 0
    assert macen.allt_i_hemmet() == fore
    assert macen.natet.hamtat() == []


def _uv_i_ci() -> str:
    """Versionen som setup-uv installerar i CI."""
    flodet = yaml.safe_load((REPOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    stegen = [steg for jobbet in flodet["jobs"].values() for steg in jobbet.get("steps", [])]
    [versionen] = {
        steg["with"]["version"] for steg in stegen if "astral-sh/setup-uv@" in steg.get("uses", "")
    }
    return versionen


def test_uv_hamtas_i_samma_version_som_i_ci(macen_utan_uv: Macen) -> None:
    macen_utan_uv.installera()
    fran_astral = [rad for rad in macen_utan_uv.natet.hamtat() if "astral.sh" in rad]
    assert fran_astral == [f"https://astral.sh/uv/{_uv_i_ci()}/install.sh"]


def test_uv_som_saknas_hamtas_utan_att_skalets_installningar_andras(macen_utan_uv: Macen) -> None:
    macen = macen_utan_uv
    macen.installera()
    assert [rad for rad in macen.natet.hamtat() if rad.startswith("https://astral.sh/")]
    assert (macen.hem / ".local/bin/uv").is_file()
    assert {vag.name for vag in macen.hem.iterdir()} == {".local", "Desktop"}


def test_ikonen_hittar_uv_som_installationen_har_hamtat(macen_utan_uv: Macen) -> None:
    macen = macen_utan_uv
    macen.installera()
    mappen = _manuell_hantering(macen)
    svar = macen.dubbelklicka()
    assert svar.returncode == 0, svar.stdout + svar.stderr
    assert macen.starten()[-1:] == [str(mappen)]


@pytest.mark.parametrize(
    "lagg_uv",
    [
        pytest.param(Macen.lagg_uv_i_path, id="i PATH"),
        pytest.param(Macen.lagg_uv_i_hemmet, id="i ~/.local/bin"),
    ],
)
def test_uv_som_finns_hamtas_inte(macen_utan_uv: Macen, lagg_uv: Callable) -> None:
    lagg_uv(macen_utan_uv)
    macen_utan_uv.installera()
    assert [rad for rad in macen_utan_uv.natet.hamtat() if "astral.sh" in rad] == []


@MISSLYCKADE
def test_en_misslyckad_hamtning_andrar_inte_det_som_ar_installerat(
    macen: Macen, misslyckas: Callable
) -> None:
    macen.installera()
    fore = macen.allt_i_hemmet()
    macen.natet.publicera(innehallet("2"))
    misslyckas(macen.natet)
    macen.kor_som_fil()
    assert macen.allt_i_hemmet() == fore


def _misslyckas_utan_ikon(macen: Macen) -> None:
    """Kör den första installationen, som ska säga att den misslyckades."""
    svar = macen.kor_som_fil()
    assert svar.returncode != 0, svar.stdout + svar.stderr
    assert list(macen.ikonen.parent.iterdir()) == []
    assert "Installationen misslyckades." in svar.stderr


@MISSLYCKADE
def test_en_misslyckad_forsta_hamtning_lamnar_ingen_ikon(
    macen: Macen, misslyckas: Callable
) -> None:
    misslyckas(macen.natet)
    _misslyckas_utan_ikon(macen)


@pytest.mark.parametrize(
    "misslyckas",
    [
        pytest.param(Macen.uv_gar_inte_att_hamta, id="uv"),
        pytest.param(Macen.paketen_gar_inte_att_hamta, id="verktygets paket"),
    ],
)
def test_utan_uv_eller_paketen_lamnas_ingen_ikon(macen: Macen, misslyckas: Callable) -> None:
    misslyckas(macen)
    _misslyckas_utan_ikon(macen)


@pytest.mark.parametrize("enheterna", ["Delade enheter", "Shared drives"])
def test_ikonen_hamtar_den_senaste_versionen_och_oppnar_manuell_hantering(
    macen: Macen, enheterna: str
) -> None:
    macen.installera()
    mappen = _manuell_hantering(macen, enheterna)
    macen.natet.publicera(innehallet("2"))
    svar = macen.dubbelklicka()
    assert svar.returncode == 0, svar.stdout + svar.stderr
    assert macen.installerat() == innehallet("2")
    argument = macen.starten()
    assert "--frozen" in argument, argument
    assert any(str(macen.verktyget) in varde for varde in argument), argument
    assert argument[-1] == str(mappen), argument


@MISSLYCKADE
def test_ikonen_startar_den_installerade_versionen_nar_hamtningen_misslyckas(
    macen: Macen, misslyckas: Callable
) -> None:
    macen.installera()
    mappen = _manuell_hantering(macen)
    vanlig_start = macen.dubbelklicka().stdout.splitlines()
    misslyckas(macen.natet)
    svar = macen.dubbelklicka()
    assert svar.returncode == 0, svar.stdout + svar.stderr
    assert macen.installerat() == innehallet("1")
    assert macen.starten()[-1:] == [str(mappen)]
    assert set(svar.stdout.splitlines()) - set(vanlig_start), (
        "säger inte att hämtningen misslyckades"
    )


def test_ikonen_sager_att_google_drive_ska_startas_nar_mappen_saknas(macen: Macen) -> None:
    macen.installera()
    svar = macen.dubbelklicka()
    assert svar.returncode == 1, svar.stdout + svar.stderr
    assert "Google Drive" in svar.stdout + svar.stderr
    assert macen.starten() == []


def test_ikonen_oppnar_mappen_i_forsta_argumentet_i_stallet(macen: Macen) -> None:
    macen.installera()
    _manuell_hantering(macen)
    musiken = macen.hem / "Min musik"
    musiken.mkdir()
    svar = macen.dubbelklicka(str(musiken))
    assert svar.returncode == 0, svar.stdout + svar.stderr
    assert macen.starten()[-1:] == [str(musiken)]


def _lamnar_spar(macen: Macen, rader: list[str]) -> bool:
    """Kör början av skriptet, som när hämtningen till sh bryts."""
    fore = macen.allt_i_hemmet()
    halva = macen.rot / "halva.sh"
    halva.write_text("".join(rader), encoding="utf-8")
    macen.kor_genom_standard_in(halva)
    return macen.allt_i_hemmet() != fore or macen.natet.hamtat() != []


def test_ett_avbrutet_skript_gor_inget(macen: Macen) -> None:
    """Skriptet bryts efter varje rad före den sista som gör något."""
    rader = SKRIPTET.read_text(encoding="utf-8").splitlines(keepends=True)
    kod = [nummer for nummer, rad in enumerate(rader) if rad.strip() and rad.strip()[0] != "#"]
    brutna = range(1, kod[-1] + 1)
    forsta = next((antal for antal in brutna if _lamnar_spar(macen, rader[:antal])), None)
    assert forsta is None, f"skriptet gör något redan efter rad {forsta}"
