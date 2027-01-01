# SPDX-License-Identifier: GPL-2.0-or-later
"""Genrevalet och vänsterlistan visar genrerna i hela Sorterat, och förslagen skrivs först när
användaren väljer (T211, R25 punkt 7)."""

import threading
from pathlib import Path
from typing import Any

import pytest
from genreapp import FIL, GENRE, Anvandaren, appen, appen_lasande, i_appen
from genrefacit import SIGNATURERNA
from genreljud import signaturen, skriv_lat, vardet
from genreredigerare import hitta_sorterat
from mutagen.mp3 import MP3
from textual.widgets import Static

MANUELL = "Manuell hantering"
LATARNA = {
    "Sorterat/Dance/a.mp3": "2 DANCE",
    "Sorterat/b.mp3": "2 RADIO 80s",
    "Sorterat/c.mp3": "2 RADIO 80s",
    f"{MANUELL}/under/d.mp3": "Fel tagg",
}
I_DRIVE = "Library/CloudStorage/GoogleDrive-x/Delade enheter/Musiksortering/Sorterat"


@pytest.fixture
def enhet(tmp_path: Path) -> Path:
    """Två genrer i Sorterat, en trasig fil där och en låt med en annan genre.

    Den vanligaste genren, som blir förslaget, är inte först i bokstavsordning.
    """
    rot = tmp_path / "enhet"
    for namn, genre in LATARNA.items():
        skriv_lat(rot / namn, genre)
    (rot / "Sorterat/trasig.mp3").write_bytes(b"inte ljud" * 50)
    (rot / "Osorterat").mkdir()
    return rot


def _kallan(anvandaren: Anvandaren) -> str:
    return str(anvandaren.app.screen.query_one("#kallan", Static).content)


# --- Var Sorterat finns --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "start",
    [".", MANUELL, f"{MANUELL}/under", "Sorterat", "Sorterat/Dance", "Osorterat"],
)
def test_sorterat_hittas_i_samma_enhet_som_mappen(enhet: Path, start: str) -> None:
    assert hitta_sorterat(enhet / start) == enhet / "Sorterat"


def test_sorterat_hittas_i_google_drive_nar_mappen_ligger_utanfor(
    hemmet: Path, tmp_path: Path
) -> None:
    assert hitta_sorterat(tmp_path) is None
    (hemmet / I_DRIVE).mkdir(parents=True)
    assert hitta_sorterat(tmp_path) == hemmet / I_DRIVE


# --- Genrerna i hela Sorterat --------------------------------------------------------------------


@i_appen
async def test_genrevalet_visar_genrerna_i_hela_sorterat(enhet: Path) -> None:
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("g")
        rader = anvandaren.valets_rader()
        assert _kallan(anvandaren) == "Genrer från 4 låtar i Sorterat, 1 gick inte att läsa"
    assert [rad.removeprefix("★ ").split("  (")[0] for rad in rader] == [
        "2 RADIO 80s",
        "2 DANCE",
        "Fel tagg",
    ]
    assert rader[2] == "Fel tagg  (1, kan inte bli en genre)"
    assert not any("kan inte bli en genre" in rad for rad in rader[:2])


@i_appen
async def test_vansterlistan_visar_genrerna_i_hela_sorterat(enhet: Path) -> None:
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        assert anvandaren.sidans_rader() == [
            "Alla  (1)",
            "Fel tagg  (1)",
            "Fler genrer i Sorterat (g byter)",
            "2 DANCE  (1)",
            "2 RADIO 80s  (2)",
        ]
        raderna = anvandaren.sidan().options
        assert [rad.disabled for rad in raderna] == [False, False, True, True, True]


@i_appen
async def test_vansterlistan_markerar_bara_en_genre_som_inte_finns_i_sorterat(enhet: Path) -> None:
    async with appen(enhet, enhet / "Sorterat") as anvandaren:
        stilarna = {str(rad.prompt): str(rad.prompt.style) for rad in _genreraderna(anvandaren)}
    assert stilarna == {"2 DANCE  (1)": "", "2 RADIO 80s  (2)": "", "Fel tagg  (1)": "yellow"}


def _genreraderna(anvandaren: Anvandaren) -> list[Any]:
    """Vänsterlistan utan raden Alla."""
    return list(anvandaren.sidan().options[1:])


@pytest.fixture
def trogt_sorterat(enhet: Path, monkeypatch: pytest.MonkeyPatch) -> threading.Event:
    """Filerna i Sorterat går inte att läsa förrän provet släpper dem."""
    slapp, riktiga = threading.Event(), MP3.__init__

    def vantande(ljud: MP3, fil: Any, *argument: Any, **namngivna: Any) -> None:
        if Path(fil).is_relative_to(enhet / "Sorterat"):
            slapp.wait(10)
        riktiga(ljud, fil, *argument, **namngivna)

    monkeypatch.setattr(MP3, "__init__", vantande)
    return slapp


@i_appen
async def test_det_oppna_genrevalet_fylls_pa_nar_sorterat_ar_last(
    enhet: Path, trogt_sorterat: threading.Event
) -> None:
    async with appen_lasande(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tills(anvandaren.raderna)
        await anvandaren.pilot.press("g")
        await anvandaren.tills(anvandaren.rutan_ar_oppen)
        fore, kallan = anvandaren.valets_rader(), _kallan(anvandaren)
        trogt_sorterat.set()
        await anvandaren.lugn()
        efter = anvandaren.valets_rader()
    assert len(fore) == 1
    assert fore[0].startswith("Fel tagg")
    assert "Läser" in kallan
    assert len(efter) == 3


@i_appen
async def test_en_genre_ar_ny_tills_sorterat_ar_last(
    enhet: Path, trogt_sorterat: threading.Event
) -> None:
    fil = enhet / MANUELL / "under/d.mp3"
    async with appen_lasande(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tills(anvandaren.raderna)
        await anvandaren.pilot.press("g")
        await anvandaren.tills(anvandaren.rutan_ar_oppen)
        await anvandaren.pilot.press(*"2 DANCE", "enter")
        await anvandaren.tills(anvandaren.bekraftelsen_ar_oppen)
        texten = anvandaren.bekraftelsens_text()
        trogt_sorterat.set()
        await anvandaren.lugn()
        await anvandaren.tryck("escape")
        assert anvandaren.valets_rader() == ["★ 2 DANCE  (förslag, 1)"]
        await anvandaren.tryck("enter")
        assert not anvandaren.rutan_ar_oppen(), "genren finns i Sorterat"
    assert "kan redan finnas" in texten
    assert (vardet(fil, "genre"), signaturen(fil)) == (["2 DANCE"], [])


# --- En genre som låten har men som inte finns (T233, FR-016c i specs/002-sortering) -------------


@pytest.mark.parametrize(
    ("genretaggarna", "raden", "fargen"),
    [
        pytest.param(
            ["1 HOUSE SYMFONIORKESTER"],
            "+ Skapa genren: 1 HOUSE SYMFONIORKESTER  (1 låt har taggen)",
            "green",
            id="en lat",
        ),
        pytest.param(
            ["1 HOUSE SYMFONIORKESTER"] * 2,
            "+ Skapa genren: 1 HOUSE SYMFONIORKESTER  (2 låtar har taggen)",
            "green",
            id="flera latar",
        ),
        pytest.param(
            ["Deep House"],
            "Deep House  (1, kan inte bli en genre)",
            "yellow",
            id="ingen siffra",
        ),
        pytest.param(
            ["5 OTHER"] * 2,
            "5 OTHER  (2, kan inte bli en genre)",
            "yellow",
            id="aldrig en genre",
        ),
    ],
)
@i_appen
async def test_genrevalet_visar_om_en_genre_som_inte_finns_gar_att_skapa(
    enhet: Path, genretaggarna: list[str], raden: str, fargen: str
) -> None:
    for nummer, genretagg in enumerate(genretaggarna):
        skriv_lat(enhet / MANUELL / f"ny{nummer}.mp3", genretagg)
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("g")
        fargerna = anvandaren.valets_farger()
    assert raden in fargerna
    assert fargen in fargerna[raden]


@i_appen
async def test_enter_pa_raden_skapa_genren_oppnar_bekraftelsen_och_signerar(enhet: Path) -> None:
    fil = skriv_lat(enhet / MANUELL / "ny.mp3", "1 HOUSE ORKESTER")
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.sok("ny.mp3")
        await anvandaren.tryck("g")
        rader = anvandaren.valets_rader()
        plats = rader.index("+ Skapa genren: 1 HOUSE ORKESTER  (1 låt har taggen)")
        await anvandaren.tryck(*["down"] * plats, "enter")
        assert "House/Orkester" in anvandaren.bekraftelsens_text()
        assert signaturen(fil) == [], "signaturen skrevs före bekräftelsen"
        await anvandaren.tryck("enter")
    assert vardet(fil, "genre") == ["1 HOUSE ORKESTER"]
    assert signaturen(fil) == [SIGNATURERNA["1 HOUSE ORKESTER"]]


# --- Förslagen -----------------------------------------------------------------------------------


@i_appen
async def test_forslaget_visas_bara_for_en_genre_som_inte_finns_i_sorterat(enhet: Path) -> None:
    async with appen(enhet, enhet / "Sorterat") as anvandaren:
        genrerna = dict(zip(anvandaren.kolumnen(FIL), anvandaren.kolumnen(GENRE), strict=True))
    del genrerna["Sorterat/trasig.mp3"]
    assert genrerna == LATARNA | {f"{MANUELL}/under/d.mp3": "Fel tagg → 2 RADIO 80s?"}


@i_appen
async def test_genrevalet_har_forslaget_overst_med_stjarna(enhet: Path) -> None:
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("g")
        assert anvandaren.valets_rader()[0] == "★ 2 RADIO 80s  (förslag, 2)"


@i_appen
async def test_genrevalet_har_inga_forslag_for_en_lat_vars_genre_finns_i_sorterat(
    enhet: Path,
) -> None:
    async with appen(enhet / "Sorterat/Dance", enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("g")
        assert anvandaren.valets_rader() == ["2 DANCE  (1)", "2 RADIO 80s  (2)"]


@i_appen
async def test_inget_skrivs_forran_anvandaren_valjer(enhet: Path, loggen: Path) -> None:
    fil = enhet / MANUELL / "under/d.mp3"
    fore = fil.read_bytes()
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("g")
        await anvandaren.tryck("escape")
        assert fil.read_bytes() == fore
        assert not loggen.exists()
        await anvandaren.byt_genre("dance")
    assert vardet(fil, "genre") == ["2 DANCE"]


# --- Ett val i rutan -----------------------------------------------------------------------------

VALJARNA = {"klick": Anvandaren.klicka_i_valet, "tab och enter": Anvandaren.tabba_i_valet}


@pytest.mark.parametrize("valj", VALJARNA.values(), ids=VALJARNA)
@pytest.mark.parametrize(
    ("nummer", "genren"),
    [
        pytest.param(1, "2 DANCE", id="en rad som ocksa finns i vansterlistan"),
        pytest.param(3, "9 FEL", id="en rad langre ner an vansterlistans sista"),
    ],
)
@i_appen
async def test_ett_val_i_rutan_andrar_bara_laten_och_inte_filtret(
    enhet: Path, valj: Any, nummer: int, genren: str
) -> None:
    """Mappen har två genrer och valet fyra rader. Mappens genrer är nya och bekräftas."""
    fil = skriv_lat(enhet / MANUELL / "a.mp3", "8 ANNAN")
    skriv_lat(enhet / MANUELL / "b.mp3", "8 ANNAN")
    skriv_lat(enhet / MANUELL / "under/d.mp3", "9 FEL")
    ar_ny = genren not in LATARNA.values()
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("g")
        assert len(anvandaren.valets_rader()) == 4
        await valj(anvandaren, nummer)
        assert anvandaren.bekraftelsen_ar_oppen() == ar_ny
        await anvandaren.tryck(*["enter"] * ar_ny)
        assert not anvandaren.rutan_ar_oppen()
        assert anvandaren.kolumnen(FIL) == ["a.mp3", "b.mp3", "under/d.mp3"]
        assert anvandaren.sidan().highlighted == 0, "raden Alla är inte vald"
    assert vardet(fil, "genre") == [genren]
