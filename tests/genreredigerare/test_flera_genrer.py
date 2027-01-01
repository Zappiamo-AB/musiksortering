# SPDX-License-Identifier: GPL-2.0-or-later
"""En låt med flera genrer räknas efter det första värdet som inte är tomt, som i tjänsten (T216,
R25 punkt 7, FR-015 i specs/002-sortering)."""

from pathlib import Path

import pytest
from genreapp import FIL, GENRE, Anvandaren, appen, i_appen
from genregissning import tidigare_byten
from genreljud import skriv_flera_genrer, skriv_lat, vardet

I_SORTERAT = ["2 TRANCE", "Pop"]
KAND = ["", "2 DANCE", "Pop"]
OKAND = [" ", "Fel tagg", "2 DANCE"]


@pytest.fixture
def enhet(tmp_path: Path) -> Path:
    """Låtar med flera genrer både i Sorterat och i Manuell hantering."""
    rot = tmp_path / "enhet"
    skriv_flera_genrer(rot / "Sorterat/a.mp3", I_SORTERAT)
    skriv_flera_genrer(rot / "Sorterat/b.mp3", I_SORTERAT)
    skriv_lat(rot / "Sorterat/c.mp3", "2 DANCE")
    skriv_flera_genrer(rot / "Manuell hantering/dansen.mp3", KAND)
    skriv_flera_genrer(rot / "Manuell hantering/okand.mp3", OKAND)
    return rot


def _genrerna_i(rader: list[str]) -> list[str]:
    """Genren på varje rad, utan stjärnan och antalet."""
    return [rad.removeprefix("★ ").split("  (")[0] for rad in rader]


@i_appen
async def test_listan_visar_det_forsta_vardet_och_forslag_bara_nar_det_ar_okant(
    enhet: Path,
) -> None:
    async with appen(enhet / "Manuell hantering", enhet / "Sorterat") as anvandaren:
        genrerna = dict(zip(anvandaren.kolumnen(FIL), anvandaren.kolumnen(GENRE), strict=True))
    assert genrerna == {"dansen.mp3": "2 DANCE", "okand.mp3": "Fel tagg → 2 TRANCE?"}


@i_appen
async def test_vansterlistan_raknar_laten_till_det_forsta_vardet(enhet: Path) -> None:
    async with appen(enhet / "Manuell hantering", enhet / "Sorterat") as anvandaren:
        assert anvandaren.sidans_rader() == [
            "Alla  (2)",
            "2 DANCE  (1)",
            "Fel tagg  (1)",
            "Fler genrer i Sorterat (g byter)",
            "2 TRANCE  (2)",
        ]


async def _valets_genrer(anvandaren: Anvandaren, laten: str) -> list[str]:
    await anvandaren.sok(laten)
    await anvandaren.tryck("g")
    return _genrerna_i(anvandaren.valets_rader())


@pytest.mark.parametrize(
    ("laten", "genrerna"),
    [
        pytest.param("dansen", ["2 DANCE", "2 TRANCE", "Fel tagg"], id="utan forslag"),
        pytest.param("okand", ["2 TRANCE", "2 DANCE", "Fel tagg"], id="med forslag"),
    ],
)
@i_appen
async def test_valet_har_aldrig_en_hopslagen_genre(
    enhet: Path, laten: str, genrerna: list[str]
) -> None:
    async with appen(enhet / "Manuell hantering", enhet / "Sorterat") as anvandaren:
        assert await _valets_genrer(anvandaren, laten) == genrerna


@i_appen
async def test_angra_ger_tillbaka_alla_genrer(enhet: Path) -> None:
    fil = enhet / "Manuell hantering/okand.mp3"
    fore = vardet(fil, "genre")
    assert len(fore) == 3
    async with appen(enhet / "Manuell hantering", enhet / "Sorterat") as anvandaren:
        await anvandaren.sok("okand")
        await anvandaren.ny_genre("1 NYTT")
        assert vardet(fil, "genre") == ["1 NYTT"]
        await anvandaren.tryck("u")
    assert vardet(fil, "genre") == fore


def test_loggen_raknar_bytet_fran_det_forsta_vardet(tmp_path: Path) -> None:
    """Annars hittar förslagen inte bytet när låtens genre räknas efter det första värdet."""
    logg = tmp_path / "byten.jsonl"
    logg.write_text('{"falt":"genre","fore":["","Dance","Pop"],"efter":["2 DANCE"]}\n')
    assert tidigare_byten(logg) == {"Dance": {"2 DANCE": 1}}
