"""`make infrakontroll`: formateringen, valideringen och proven för rotmodulerna under `infra/`
(T055, T057, T146, T179, R13 punkt 7, R9 punkt 11).

Ett prov kör målet med den riktiga `tofu` i en tillfällig kopia av projektet: repots filer som git
känner till eller inte ignorerar, utom `tests/` och `node_modules/`, och proven i `tests/infra/`.
Kopian får en `.tf`-fil som `tofu fmt` skulle ändra. Målet ska då misslyckas och nämna filen. Finns
`infra/fakturering/.terraform` i repot länkas den in, så att inget behöver hämtas. Det provet
förutsätter att `tofu` finns i PATH.

De andra kör målet med en påhittad `tofu` (`infraprojekt.py`), som antecknar hur den anropas.
Samtidigheten prövas utan klocktider: ett steg i en modul blir klart först när de andra modulerna
har kommit så långt som provet säger. Körs modulerna i följd kommer de aldrig dit.

Gränssnittet som proven förutsätter:

- Make-variablerna `GRANS_TOFUINIT` och `GRANS_TOFUTEST` är gränserna i sekunder för `init` med
  `validate` och för `test`, per rotmodul. De går att sänka på kommandoraden.
- Modulen står i `tofu -chdir=<modul>`, eller är katalogen där `tofu` körs, och provens katalog i
  `-test-directory=<katalog>`.
- Skriptet körs från projektets rot med `--grans-init`, `--grans-test` och rotmodulerna.
- Proven läser aldrig skriptet, bara utskriften, slutkoden och anropen av `tofu`.
"""

import os
import shutil
import signal
import subprocess
import sys
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest
from grindprojekt import skriv
from infraprojekt import STEGEN, Infraprojekt, projekt_med_moduler, tomt_projekt

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Målet ska stanna redan vid formateringen.
MALETS_GRANS = 120
FELFORMATERAD = "infra/fakturering/felformaterad.tf"
FELFORMATERAD_TEXT = 'locals {\n  namn="felformaterad"\n}\n'
INITIERAD = "infra/fakturering/.terraform"
# Påhittade rotmoduler, i den ordning som målet ska skriva dem.
MODULERNA = ("alfa", "beta", "gamma")
ALLA_STEG = {f"{modul} {steg}" for modul in MODULERNA for steg in STEGEN}
# Sekunder. Räcker för den påhittade tofu också när datorn är belastad.
SANKT_GRANS = 5
# Sekunder. Kortare än den påhittade tofus väntan, så att ett avbrott som inte biter syns.
AVBROTTETS_GRANS = 20
SKRIPTET = (
    sys.executable,
    "scripts/infrakontroll.py",
    "--grans-init",
    "120",
    "--grans-test",
    "120",
)
CACHEN = ".cache/opentofu-providers"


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


def _egen_hemkatalog(katalog: Path) -> dict[str, str]:
    """Miljön med en egen hemkatalog, så att målet aldrig skapar den riktiga cachen."""
    utan_cachen = {k: v for k, v in os.environ.items() if k != "TF_PLUGIN_CACHE_DIR"}
    return {**utan_cachen, "HOME": str(katalog)}


def _make(kopia: Path, mal: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", mal],
        cwd=kopia,
        env=_egen_hemkatalog(kopia),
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


def _torrkorning(mal: str, hem: Path) -> list[str]:
    """Kommandona som `make -n` skriver för målet i repot."""
    svar = subprocess.run(
        ["make", "-n", mal],
        cwd=REPOT,
        env=_egen_hemkatalog(hem),
        capture_output=True,
        text=True,
        check=False,
    )
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return svar.stdout.splitlines()


def test_make_check_kor_infrakontroll(tmp_path: Path) -> None:
    infrakontroll = _torrkorning("infrakontroll", tmp_path)
    check = _torrkorning("check", tmp_path)
    assert infrakontroll, "make infrakontroll har inga kommandon"
    saknas = [rad for rad in infrakontroll if rad not in check]
    assert not saknas, f"make check kör inte {saknas}"


# --- Rotmodulerna i repot ------------------------------------------------------------------


def _infraproven() -> list[str]:
    """Katalogerna under `tests/infra/` som har prov för `tofu test`."""
    kataloger = {fil.parent for fil in (REPOT / "tests/infra").glob("*/*.tftest.hcl")}
    return sorted(katalog.name for katalog in kataloger)


@pytest.fixture(scope="module")
def repots_moduler(tmp_path_factory: pytest.TempPathFactory) -> Infraprojekt:
    """Målet kört med repots rotmoduler och prov, och den påhittade tofu."""
    projektet = tomt_projekt(tmp_path_factory.mktemp("repots-moduler"))
    utan_hamtat = shutil.ignore_patterns(".terraform")
    shutil.copytree(REPOT / "infra", projektet.rot / "infra", ignore=utan_hamtat)
    _kopiera_infraproven(projektet.rot)
    projektet.make()
    return projektet


@pytest.mark.parametrize("modul", _infraproven())
def test_make_infrakontroll_kor_proven_i_varje_katalog_under_tests_infra(
    repots_moduler: Infraprojekt, modul: str
) -> None:
    proven = {
        anropet["modul"]: anropet["provens_katalog"]
        for anropet in repots_moduler.i_modulerna("test")
    }
    assert proven.get(modul) == str((repots_moduler.rot / "tests/infra" / modul).resolve()), (
        f"make infrakontroll kör inte proven i tests/infra/{modul}: "
        f"infra/{modul} saknas eller har inga .tf-filer (R13 punkt 7)"
    )


# --- Ordningen: versionen, formateringen och stegen i modulen --------------------------------


@pytest.fixture
def projektet(tmp_path: Path) -> Infraprojekt:
    return projekt_med_moduler(tmp_path, MODULERNA)


def test_make_infrakontroll_kor_init_validate_och_test_i_foljd_for_varje_modul(
    projektet: Infraprojekt,
) -> None:
    svar = projektet.make()
    assert svar.returncode == 0, svar.stdout
    stegen = [(anropet["modul"], anropet["kommando"]) for anropet in projektet.i_modulerna()]
    for modul in MODULERNA:
        assert [steg for namn, steg in stegen if namn == modul] == list(STEGEN)


def test_make_infrakontroll_initierar_utan_backend(projektet: Infraprojekt) -> None:
    projektet.make()
    initieringarna = projektet.i_modulerna("init")
    assert len(initieringarna) == len(MODULERNA)
    assert all("-backend=false" in anropet["argument"] for anropet in initieringarna)


def test_make_infrakontroll_kontrollerar_formateringen_i_infra_och_proven(
    projektet: Infraprojekt,
) -> None:
    projektet.make()
    formateringen = [a["argument"] for a in projektet.anropen() if a["kommando"] == "fmt"]
    assert len(formateringen) == 1
    assert {"-check", "-recursive", "infra", "tests/infra"} <= set(formateringen[0])


@pytest.mark.parametrize(
    "plan",
    [
        pytest.param({"version": "OpenTofu v1.13.12"}, id="for-gammal-version"),
        pytest.param({"fallerar": "fmt"}, id="felformaterad-fil"),
    ],
)
def test_make_infrakontroll_stannar_fore_modulerna_vid_fel_version_eller_formatering(
    projektet: Infraprojekt, plan: dict[str, str]
) -> None:
    projektet.planera(**plan)
    svar = projektet.make()
    assert svar.returncode != 0, svar.stdout
    assert projektet.i_modulerna() == []


# --- Modulerna samtidigt (R9 punkt 11) -------------------------------------------------------


def _alla_borjar(steg: str) -> dict[str, list[str]]:
    """Ingen modul blir klar med steget förrän alla har börjat med det."""
    borjade = [f"{modul} {steg} borjat" for modul in MODULERNA]
    return {f"{modul} {steg}": borjade for modul in MODULERNA}


@pytest.mark.parametrize("steg", STEGEN)
def test_make_infrakontroll_kor_modulerna_samtidigt(projektet: Infraprojekt, steg: str) -> None:
    projektet.planera(vantar=_alla_borjar(steg))
    svar = projektet.make()
    assert svar.returncode == 0, svar.stdout
    assert projektet.klara() == ALLA_STEG


def _falska_rader(utskrift: str) -> list[str]:
    """Stegen med sin ström i den ordning de skrevs, till exempel `beta init stdout`."""
    return [
        rad.partition("falsk tofu: ")[2] for rad in utskrift.splitlines() if "falsk tofu" in rad
    ]


def _modulernas_foljd(raderna: list[str]) -> list[str]:
    """Modulerna i utskriften, en gång för varje sammanhängande stycke."""
    modulerna = [rad.split()[0] for rad in raderna]
    fore = ["", *modulerna]
    return [modul for modul, forra in zip(modulerna, fore, strict=False) if modul != forra]


def test_make_infrakontroll_skriver_utskriften_samlad_per_modul_i_modulernas_ordning(
    projektet: Infraprojekt,
) -> None:
    """Alla moduler skriver från `init` innan någon går vidare, och den första blir klar sist."""
    sist = {"alfa test": ["beta test klart", "gamma test klart"]}
    projektet.planera(vantar={**_alla_borjar("init"), **sist})
    svar = projektet.make()
    raderna = _falska_rader(svar.stdout)
    assert svar.returncode == 0, svar.stdout
    assert _modulernas_foljd(raderna) == list(MODULERNA), svar.stdout
    strommarna = {f"{steg} {strom}" for steg in ALLA_STEG for strom in ("stdout", "stderr")}
    assert set(raderna) == strommarna


def _de_andras_steg(modul: str) -> set[str]:
    return {steg for steg in ALLA_STEG if not steg.startswith(f"{modul} ")}


@pytest.mark.parametrize("steg", STEGEN)
def test_make_infrakontroll_blir_rod_nar_en_modul_faller_och_kor_klart_de_andra(
    projektet: Infraprojekt, steg: str
) -> None:
    """De andra modulerna blir klara med `init` först när den mellersta har fallit."""
    har_fallit = [f"beta {steg} klart"]
    projektet.planera(
        fallerar=f"beta {steg}", vantar={"alfa init": har_fallit, "gamma init": har_fallit}
    )
    svar = projektet.make()
    assert svar.returncode != 0, svar.stdout
    assert _de_andras_steg("beta") <= projektet.klara(), svar.stdout
    assert f"beta {steg} stderr" in _falska_rader(svar.stdout), "felet syns inte i utskriften"


# --- Gränserna per modul (R9 punkt 11) -------------------------------------------------------


def _lever(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def _avslutad_inom(pid: int, sekunder: float) -> bool:
    """Om processen är borta inom några sekunder, som i `test_tidsgrans.py`."""
    slut = time.monotonic() + sekunder
    while _lever(pid) and time.monotonic() < slut:
        time.sleep(0.1)
    return not _lever(pid)


@pytest.mark.parametrize(
    ("steg", "grans"), [("init", "GRANS_TOFUINIT"), ("test", "GRANS_TOFUTEST")]
)
def test_make_infrakontroll_avbryter_en_modul_som_overskrider_sin_grans(
    projektet: Infraprojekt, steg: str, grans: str
) -> None:
    """Också processen som `tofu` har startat avbryts, och de andra modulerna körs klart."""
    projektet.planera(hanger=f"beta {steg}")
    svar = projektet.make(f"{grans}={SANKT_GRANS}")
    assert svar.returncode != 0, svar.stdout
    assert f"beta {steg}" not in projektet.klara()
    assert _avslutad_inom(projektet.providerns_pid(), 5), "providern lever kvar efter gränsen"
    assert _de_andras_steg("beta") <= projektet.klara(), svar.stdout


def test_init_och_validate_har_en_gemensam_grans(projektet: Infraprojekt) -> None:
    """Var för sig ryms stegen i gränsen, men inte tillsammans."""
    projektet.planera(sover={"beta init": 3, "beta validate": 3})
    svar = projektet.make(f"GRANS_TOFUINIT={SANKT_GRANS}")
    assert svar.returncode != 0, svar.stdout
    assert "beta init" in projektet.klara()
    assert "beta validate" not in projektet.klara()


@pytest.mark.parametrize("grans", ["GRANS_TOFUINIT", "GRANS_TOFUTEST"])
def test_gransen_ar_120_sekunder(grans: str) -> None:
    raderna = (REPOT / "Makefile").read_text(encoding="utf-8").splitlines()
    assert f"{grans} := 120" in raderna


# --- Avbrottet, och ett projekt utan rotmoduler (R9 punkt 11) ---------------------------------


@contextmanager
def _startat(projektet: Infraprojekt, *kommando: str) -> Iterator[subprocess.Popen[bytes]]:
    """Kommandot i en egen processgrupp, som i en terminal. Gruppen är borta efter provet."""
    with (projektet.bas / "utskriften").open("wb") as utskriften:
        process = subprocess.Popen(
            kommando,
            cwd=projektet.rot,
            env={"PATH": f"{projektet.bas / 'bin'}:/usr/bin:/bin", "HOME": str(projektet.hem)},
            stdin=subprocess.DEVNULL,
            stdout=utskriften,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    try:
        yield process
    finally:
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()


def _alla_moduler_kor(projektet: Infraprojekt) -> bool:
    """Om varje modul har börjat med `init` och providern har skrivit sitt processnummer."""
    handelserna = projektet.bas / "handelserna"
    providern = handelserna / "providern"
    borjade = all((handelserna / f"{modul} init borjat").exists() for modul in MODULERNA)
    return borjade and providern.exists() and bool(providern.read_text(encoding="utf-8"))


def _utskriften(projektet: Infraprojekt) -> str:
    return (projektet.bas / "utskriften").read_text(encoding="utf-8")


def _vanta_tills(projektet: Infraprojekt, villkoret: Callable[[Infraprojekt], bool]) -> None:
    slut = time.monotonic() + MALETS_GRANS
    while not villkoret(projektet) and time.monotonic() < slut:
        time.sleep(0.02)
    assert villkoret(projektet), _utskriften(projektet)


def _modulernas_processer(projektet: Infraprojekt) -> list[int]:
    """Processnumren för `tofu init` i varje modul, ur anropens filnamn, och för providern."""
    filerna = (projektet.bas / "anropen").glob("*.json")
    initieringarna = [fil for fil in filerna if '"kommando": "init"' in fil.read_text("utf-8")]
    return [*(int(fil.stem.split("-")[1]) for fil in initieringarna), projektet.providerns_pid()]


VANTAR_PA_BETA = ["beta init klart"]
SKRIPTET_MED_MODULERNA = (*SKRIPTET, *(f"infra/{modul}" for modul in MODULERNA))
AVBROTTEN = pytest.mark.parametrize(
    ("kommandot", "skicka", "signalen"),
    [
        # Terminalen skickar Ctrl-C till hela gruppen: make och skriptet, men inte tofu.
        pytest.param(("make", "infrakontroll"), os.killpg, signal.SIGINT, id="malet-ctrl-c"),
        pytest.param(("make", "infrakontroll"), os.killpg, signal.SIGTERM, id="malet-sigterm"),
        pytest.param(SKRIPTET_MED_MODULERNA, os.kill, signal.SIGINT, id="skriptet-ctrl-c"),
        pytest.param(SKRIPTET_MED_MODULERNA, os.kill, signal.SIGTERM, id="skriptet-sigterm"),
    ],
)


@AVBROTTEN
def test_ett_avbrott_lamnar_varken_tofu_eller_providern_kvar(
    projektet: Infraprojekt,
    kommandot: tuple[str, ...],
    skicka: Callable[[int, int], None],
    signalen: signal.Signals,
) -> None:
    """Signalen skickas när alla moduler är mitt i `init` och en av dem har startat providern."""
    projektet.planera(
        hanger="beta init", vantar={"alfa init": VANTAR_PA_BETA, "gamma init": VANTAR_PA_BETA}
    )
    with _startat(projektet, *kommandot) as process:
        _vanta_tills(projektet, _alla_moduler_kor)
        processerna = _modulernas_processer(projektet)
        skicka(process.pid, signalen)
        slutkoden = process.wait(timeout=AVBROTTETS_GRANS)
    assert slutkoden != 0
    assert len(processerna) == len(MODULERNA) + 1
    kvar = [pid for pid in processerna if not _avslutad_inom(pid, 5)]
    assert not kvar, "tofu eller providern lever kvar efter avbrottet"


def _modulerna_visas_en_gang(projektet: Infraprojekt, stegen: list[str]) -> None:
    """Stegens rader finns en gång var, samlade per modul i modulernas ordning."""
    utskriften = _utskriften(projektet)
    raderna = _falska_rader(utskriften)
    vantade = [f"{steg} {strom}" for steg in stegen for strom in ("stdout", "stderr")]
    assert sorted(raderna) == sorted(vantade), utskriften
    assert _modulernas_foljd(raderna) == list(MODULERNA), utskriften


@AVBROTTEN
def test_ett_avbrott_visar_det_som_varje_modul_har_hunnit_skriva(
    projektet: Infraprojekt,
    kommandot: tuple[str, ...],
    skicka: Callable[[int, int], None],
    signalen: signal.Signals,
) -> None:
    """Ingen modul är redovisad när signalen kommer, och `beta` är den som hänger."""
    projektet.planera(
        hanger="beta init", vantar={"alfa init": VANTAR_PA_BETA, "gamma init": VANTAR_PA_BETA}
    )
    with _startat(projektet, *kommandot) as process:
        _vanta_tills(projektet, _alla_moduler_kor)
        skicka(process.pid, signalen)
        process.wait(timeout=AVBROTTETS_GRANS)
    _modulerna_visas_en_gang(projektet, [f"{modul} init" for modul in MODULERNA])


def _alfa_ar_redovisad(projektet: Infraprojekt) -> bool:
    return "alfa test stderr" in _utskriften(projektet) and _alla_moduler_kor(projektet)


def test_ett_avbrott_visar_inte_en_redovisad_modul_igen(projektet: Infraprojekt) -> None:
    """`alfa` är klar och redovisad när signalen kommer, men inte de andra."""
    projektet.planera(hanger="beta init", vantar={"gamma init": VANTAR_PA_BETA})
    with _startat(projektet, *SKRIPTET_MED_MODULERNA) as process:
        _vanta_tills(projektet, _alfa_ar_redovisad)
        process.send_signal(signal.SIGINT)
        process.wait(timeout=AVBROTTETS_GRANS)
    alfas_steg = [f"alfa {steg}" for steg in STEGEN]
    _modulerna_visas_en_gang(projektet, [*alfas_steg, "beta init", "gamma init"])


def test_skriptet_svarar_0_utan_rotmoduler(tmp_path: Path) -> None:
    projektet = tomt_projekt(tmp_path)
    with _startat(projektet, *SKRIPTET) as process:
        slutkoden = process.wait(timeout=AVBROTTETS_GRANS)
    assert slutkoden == 0, _utskriften(projektet)
    assert projektet.anropen() == []


# --- Cachen för providers (R9 punkt 11) --------------------------------------------------------


def _cacherna(projektet: Infraprojekt) -> set[tuple[str, bool]]:
    """Cachen som `tofu init` fick i varje modul, och om katalogen fanns."""
    return {(a["cachen"], a["cachen_finns"]) for a in projektet.i_modulerna("init")}


def test_make_infrakontroll_skapar_och_anvander_cachen_i_hemkatalogen(
    projektet: Infraprojekt,
) -> None:
    svar = projektet.make()
    assert _cacherna(projektet) == {(str(projektet.hem / CACHEN), True)}, svar.stdout


def test_make_infrakontroll_behaller_en_cache_som_redan_ar_satt(projektet: Infraprojekt) -> None:
    egen = projektet.bas / "egen-cache"
    egen.mkdir()
    svar = projektet.make(TF_PLUGIN_CACHE_DIR=str(egen))
    assert _cacherna(projektet) == {(str(egen), True)}, svar.stdout
