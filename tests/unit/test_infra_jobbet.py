"""Schemat i `infra/sortering/` byggs ur konfigurationen och startas i kod (T061, T080, T177).

R15 punkt 1, 9 och 10 och R24 punkt 13 i 002-sortering. `tests/infra/sortering/sortering.tftest.hcl`
prövar att schemat bara finns i prod, är pausat och har rätt cron-uttryck. Men `tofu test` ser bara
de resurser det nämner, och inte varifrån ett värde kommer. Provet läser därför modulernas `*.tf`
som text, utan kommentarer: `sortering` är det enda schemat, `local.sorteringen_startad` är `false`
och styr både pausen och spärren `SORTERING`, och cron-uttrycket och tidszonen står inte för hand.
Provet visar också att sökningarna hittar felen i en påhittad modul.
"""

import re
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
MODULEN = "infra/sortering"
INSTALLNINGARNA = "config/sortering/installningar.json"
KOMMENTAR = re.compile(r"(?:^|\s)#.*$", re.MULTILINE)
SCHEMARESURS = re.compile(r'resource\s+"google_cloud_scheduler_job"\s+"([^"]+)"')
JOBBRESURS = re.compile(r'resource\s+"google_cloud_run_v2_job"\s+"([^"]+)"')
PAUSAT = re.compile(r"^\s*paused\s*=\s*(\S.*?)\s*$", re.MULTILINE)
SPARREN = re.compile(r"^\s*SORTERING\s*=\s*(\S.*?)\s*$", re.MULTILINE)
STARTAD = re.compile(r"^\s*sorteringen_startad\s*=\s*(\S.*?)\s*$", re.MULTILINE)
VARDET = "local.sorteringen_startad"
# Ett intervall eller timmar i siffror, som */10 och 7-23, eller en tidszon.
FOR_HAND = re.compile(r"\*/\d+|\b\d{1,2}-\d{1,2}\b|Europe/\w+")


def _koden(rot: Path, modulen: str = MODULEN) -> str:
    filerna = sorted((rot / modulen).glob("*.tf"))
    return KOMMENTAR.sub("", "\n".join(fil.read_text("utf-8") for fil in filerna))


def test_modulen_har_jobbet_och_schemat_sortering_och_inget_annat_schema() -> None:
    koden = _koden(REPOT)
    assert JOBBRESURS.findall(koden) == ["sortering"], f"{MODULEN} (R24 punkt 3)"
    assert SCHEMARESURS.findall(koden) == ["sortering"], f"{MODULEN} (R24 punkt 13)"


@pytest.mark.parametrize("modulen", ["infra/ci", "infra/fakturering"])
def test_de_andra_modulerna_har_inget_schema(modulen: str) -> None:
    assert SCHEMARESURS.findall(_koden(REPOT, modulen)) == [], f"{modulen} (R24 punkt 13)"


def test_sorteringen_ar_inte_startad_i_kod() -> None:
    startad = STARTAD.findall(_koden(REPOT))
    assert startad == ["false"], f"{VARDET} är {startad}, ska vara false tills T104 (R15 punkt 10)"


def test_schemats_paus_styrs_av_vardet_i_koden() -> None:
    pausat = PAUSAT.findall(_koden(REPOT))
    assert pausat == [f"!{VARDET}"], f"paused är {pausat}, ska styras av {VARDET} (R15 punkt 10)"


def test_sparren_styrs_av_samma_varde_som_pausen() -> None:
    sparren = SPARREN.findall(_koden(REPOT))
    assert len(sparren) == 1, f"SORTERING sätts {len(sparren)} gånger i {MODULEN} (R15 punkt 10)"
    assert VARDET in sparren[0], f"SORTERING är {sparren[0]}, ska styras av {VARDET}"


def test_cron_uttrycket_och_tidszonen_byggs_ur_installningarna() -> None:
    koden = _koden(REPOT)
    for_hand = FOR_HAND.findall(koden)
    assert INSTALLNINGARNA in koden, f"{MODULEN} läser inte {INSTALLNINGARNA} (R15 punkt 1)"
    assert not for_hand, f"{for_hand} står för hand i {MODULEN} (R15 punkt 1)"


@pytest.mark.parametrize(
    ("sokningen", "text", "forvantat"),
    [
        (SCHEMARESURS, 'resource "google_cloud_scheduler_job" "extra" {}\n', ["extra"]),
        (SCHEMARESURS, 'resource "google_cloud_run_v2_job" "sortering" {}\n', []),
        (PAUSAT, "  paused = var.pausat\n", ["var.pausat"]),
        (PAUSAT, "  paused = false # till T104\n", ["false"]),
        (PAUSAT, "  # paused = true\n", []),
        (SPARREN, '    SORTERING   = "pa"\n', ['"pa"']),
        (STARTAD, "  sorteringen_startad = var.startad\n", ["var.startad"]),
        (STARTAD, "  # sorteringen_startad = false\n", []),
        (FOR_HAND, '  schedule = "*/10 0-2,7-23 * * *"\n', ["*/10", "0-2", "7-23"]),
        (FOR_HAND, '  time_zone = "Europe/Stockholm"\n', ["Europe/Stockholm"]),
        (FOR_HAND, '  schedule = "*/${local.a} 0-${local.b},${local.c}-23 * * *"\n', []),
        (FOR_HAND, '  region = "europe-west1"\n', []),
    ],
)
def test_sokningarna_hittar_felen_i_en_pahittad_modul(
    tmp_path: Path, sokningen: re.Pattern[str], text: str, forvantat: list[str]
) -> None:
    skriv(tmp_path, f"{MODULEN}/main.tf", text)
    assert sokningen.findall(_koden(tmp_path)) == forvantat
