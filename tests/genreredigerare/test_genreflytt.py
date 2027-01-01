# SPDX-License-Identifier: GPL-2.0-or-later
"""En flytt till Osorterat skriver aldrig över en fil och görs aldrig från Sorterat (T211, R25
punkt 7).

Låtarnas genre finns i Sorterat, så att flytten görs utan rutan om en ny genre (FR-016c i
specs/002-sortering). Den provas i test_ny_genre_vid_flytt.py."""

from pathlib import Path

import pytest
from genreapp import FIL, appen, i_appen
from genreljud import skriv_lat, skriv_ton

MANUELL = "Manuell hantering"
LATARNA = (
    f"{MANUELL}/a.mp3",
    f"{MANUELL}/under/b.mp3",
    f"{MANUELL}/krock.mp3",
    "Dubbletter/c.mp3",
    "Sorterat/Dance/s.mp3",
)


@pytest.fixture
def enhet(tmp_path: Path) -> Path:
    """En delad enhet med en krock i Osorterat och en låt utan taggar i Manuell hantering."""
    rot = tmp_path / "enhet"
    for lat in LATARNA:
        skriv_lat(rot / lat)
    skriv_ton(rot / MANUELL / "utan_tagg.mp3")
    (rot / "Osorterat").mkdir()
    (rot / "Osorterat/krock.mp3").write_bytes(b"annan")
    return rot


def _filerna(enhet: Path) -> dict[str, bytes]:
    """Varje fil i enheten med innehållet."""
    return {
        str(fil.relative_to(enhet)): fil.read_bytes() for fil in enhet.rglob("*") if fil.is_file()
    }


def _med_flyttade(filerna: dict[str, bytes], flyttar: dict[str, str]) -> dict[str, bytes]:
    return {flyttar.get(namn, namn): innehallet for namn, innehallet in filerna.items()}


FRAN_MANUELL = {
    f"{MANUELL}/a.mp3": "Osorterat/a.mp3",
    f"{MANUELL}/under/b.mp3": "Osorterat/b.mp3",
}
FRAN_ENHETEN = FRAN_MANUELL | {"Dubbletter/c.mp3": "Osorterat/c.mp3"}
# Krocken, låten utan taggar och låten i Sorterat står kvar, och inget annat ändras.
fran_varje_mapp = pytest.mark.parametrize(
    ("mapp", "flyttar"),
    [
        pytest.param(MANUELL, FRAN_MANUELL, id="fran Manuell hantering"),
        pytest.param(".", FRAN_ENHETEN, id="fran hela enheten"),
    ],
)


@fran_varje_mapp
@i_appen
async def test_flytten_skriver_inte_over_och_ror_inte_sorterat(
    enhet: Path, mapp: str, flyttar: dict[str, str]
) -> None:
    fore = _filerna(enhet)
    async with appen(enhet / mapp, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.tryck("o")
    assert _filerna(enhet) == _med_flyttade(fore, flyttar)


@fran_varje_mapp
@i_appen
async def test_angra_flyttar_tillbaka_filerna(
    enhet: Path, mapp: str, flyttar: dict[str, str]
) -> None:
    fore = _filerna(enhet)
    async with appen(enhet / mapp, enhet / "Sorterat") as anvandaren:
        raderna = anvandaren.raderna()
        await anvandaren.tryck("a")
        await anvandaren.tryck("o")
        assert _filerna(enhet) != fore
        await anvandaren.tryck("u")
        assert anvandaren.raderna() == raderna
    assert _filerna(enhet) == fore


@i_appen
async def test_listan_visar_de_flyttade_bara_nar_osorterat_ar_med(enhet: Path) -> None:
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.tryck("o")
        assert sorted(anvandaren.kolumnen(FIL)) == ["krock.mp3", "utan_tagg.mp3"]
    async with appen(enhet, enhet / "Sorterat") as anvandaren:
        assert "Osorterat/a.mp3" in anvandaren.kolumnen(FIL)


@i_appen
async def test_flytten_behaller_samma_fil(enhet: Path) -> None:
    """Google Drive ska se en flytt och inte en ny fil."""
    fore = (enhet / MANUELL / "a.mp3").stat().st_ino
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.tryck("o")
    assert (enhet / "Osorterat/a.mp3").stat().st_ino == fore


@i_appen
async def test_en_lat_i_sorterat_flyttas_inte_ens_nar_den_ar_ensam_vald(enhet: Path) -> None:
    fore = _filerna(enhet)
    async with appen(enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("o")
    assert _filerna(enhet) == fore


@i_appen
async def test_angra_later_en_fil_som_tjansten_har_sorterat_vara(enhet: Path) -> None:
    fore = _filerna(enhet)
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.tryck("o")
        (enhet / "Osorterat/a.mp3").rename(enhet / "Sorterat/Dance/a.mp3")
        await anvandaren.tryck("u")
    assert _filerna(enhet) == _med_flyttade(fore, {f"{MANUELL}/a.mp3": "Sorterat/Dance/a.mp3"})


@i_appen
async def test_angra_gar_att_gora_om_for_flytten_som_misslyckades(enhet: Path) -> None:
    fore = _filerna(enhet)
    krocken = enhet / MANUELL / "a.mp3"
    async with appen(enhet / MANUELL, enhet / "Sorterat") as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.tryck("o")
        krocken.write_bytes(b"annan")
        await anvandaren.tryck("u")
        assert (enhet / MANUELL / "under/b.mp3").exists()
        assert krocken.read_bytes() == b"annan"
        krocken.unlink()
        await anvandaren.tryck("u")
    assert _filerna(enhet) == fore
