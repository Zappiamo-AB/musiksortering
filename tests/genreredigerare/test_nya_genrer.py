# SPDX-License-Identifier: GPL-2.0-or-later
"""En ny genre bekräftas och signeras (T225, FR-016b och R26 punkt 1, 2 och 9 i
specs/002-sortering)."""

import shutil
from collections.abc import Callable
from pathlib import Path
from typing import Any, BinaryIO

import pytest
from genreapp import Anvandaren, appen, i_appen
from genrefacit import GENRERNA, SIGNATURERNA
from genreljud import (
    LATARNA,
    MED_ID3,
    id3_versionen,
    ljudet,
    ovriga_utan_signaturen,
    satt_signaturen,
    signaturen,
    skriv_lat,
    vardet,
)
from mutagen.mp3 import MP3

NY = "1 HOUSE ORKESTER"
I_SORTERAT = "2 DANCE"
KAN_FINNAS = "kan redan finnas"


@pytest.fixture
def sorterat(tmp_path: Path) -> Path:
    """Sorterat med en enda genre."""
    skriv_lat(tmp_path / "Sorterat/a.mp3", I_SORTERAT)
    return tmp_path / "Sorterat"


@pytest.fixture
def laten(tmp_path: Path) -> Path:
    """En ensam låt i Manuell hantering, med en genre som inte finns i Sorterat."""
    return skriv_lat(tmp_path / "Manuell hantering/lat.mp3", "Fel tagg")


def _genre_och_signatur(fil: Path) -> tuple[list[str], list[str]]:
    return vardet(fil, "genre"), signaturen(fil)


def _i_alla_format(musik: Path, las: Callable[[Path], Any]) -> dict[str, Any]:
    return {namn: las(musik / namn) for namn in LATARNA}


async def _signera_alla(anvandaren: Anvandaren, genretagg: str = NY) -> None:
    await anvandaren.tryck("a")
    await anvandaren.ny_genre(genretagg)


# --- Signaturen i filen --------------------------------------------------------------------------


@pytest.mark.parametrize("genretagg", [NY, "4 LOUNGE KVÄLL"])
@i_appen
async def test_en_ny_genre_skrivs_med_signaturen_i_alla_format(
    musik: Path, sorterat: Path, genretagg: str
) -> None:
    async with appen(musik, sorterat) as anvandaren:
        await _signera_alla(anvandaren, genretagg)
    vantat = ([genretagg], [SIGNATURERNA[genretagg]])
    assert _i_alla_format(musik, _genre_och_signatur) == dict.fromkeys(LATARNA, vantat)


@i_appen
async def test_signeringen_ror_inte_ljudet_eller_de_andra_taggarna(
    musik: Path, sorterat: Path
) -> None:
    falten, ljud = _i_alla_format(musik, ovriga_utan_signaturen), _i_alla_format(musik, ljudet)
    versionerna = [id3_versionen(musik / namn) for namn in MED_ID3]
    async with appen(musik, sorterat) as anvandaren:
        await _signera_alla(anvandaren)
    assert _i_alla_format(musik, ovriga_utan_signaturen) == falten
    assert _i_alla_format(musik, ljudet) == ljud
    assert [id3_versionen(musik / namn) for namn in MED_ID3] == versionerna


@i_appen
async def test_angra_efter_signeringen_ger_tillbaka_genren_utan_signatur(
    musik: Path, sorterat: Path
) -> None:
    fore = _i_alla_format(musik, _genre_och_signatur)
    async with appen(musik, sorterat) as anvandaren:
        await _signera_alla(anvandaren)
        await anvandaren.tryck("u")
    assert _i_alla_format(musik, _genre_och_signatur) == fore


@i_appen
async def test_ett_byte_till_en_genre_i_sorterat_tar_bort_signaturen_och_angra_ger_den_tillbaka(
    musik: Path, sorterat: Path
) -> None:
    """Appen startas om efter signeringen, så att signaturen bara finns i filerna."""
    async with appen(musik, sorterat) as anvandaren:
        await _signera_alla(anvandaren)
    signerade = _i_alla_format(musik, _genre_och_signatur)
    async with appen(musik, sorterat) as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.byt_genre("dance")
        bytta = _i_alla_format(musik, _genre_och_signatur)
        await anvandaren.tryck("u")
    assert bytta == dict.fromkeys(LATARNA, ([I_SORTERAT], []))
    assert _i_alla_format(musik, _genre_och_signatur) == signerade


@i_appen
async def test_angra_ger_tillbaka_signaturen_som_den_stod_ocksa_nar_den_inte_galler(
    laten: Path, sorterat: Path
) -> None:
    satt_signaturen(laten, SIGNATURERNA[NY])
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.byt_genre("dance")
        bytt = _genre_och_signatur(laten)
        await anvandaren.tryck("u")
    assert bytt == ([I_SORTERAT], [])
    assert _genre_och_signatur(laten) == (["Fel tagg"], [SIGNATURERNA[NY]])


@i_appen
async def test_en_ny_titel_behaller_signaturen(laten: Path, sorterat: Path) -> None:
    satt_signaturen(laten, SIGNATURERNA[NY])
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.tryck("t")
        await anvandaren.skriv("Ny titel")
    assert vardet(laten, "titel") == ["Ny titel"]
    assert signaturen(laten) == [SIGNATURERNA[NY]]


# --- Den kontrollerade kopian --------------------------------------------------------------------

RIKTIGA_SPARANDET = MP3.save


@pytest.mark.parametrize("ramen", ["TXXX:MUSIKSORTERING_GENRE", "TCON", "GEOB"])
@i_appen
async def test_laten_ar_orord_nar_kopian_saknar_signaturen_genren_eller_cue_points(
    laten: Path, sorterat: Path, monkeypatch: pytest.MonkeyPatch, ramen: str
) -> None:
    def tappar_ramen(ljud: MP3, *argument: Any, **namngivna: Any) -> None:
        ljud.tags.delall(ramen)
        RIKTIGA_SPARANDET(ljud, *argument, **namngivna)

    fore = laten.read_bytes()
    monkeypatch.setattr(MP3, "save", tappar_ramen)
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.ny_genre(NY)
        felen = [m for m in anvandaren.meddelandena() if m.severity == "error"]
    assert laten.read_bytes() == fore
    assert len(felen) == 1


@i_appen
async def test_genren_och_signaturen_skrivs_i_filen_pa_en_gang(
    laten: Path, sorterat: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    riktiga, skrivna = shutil.copyfileobj, []

    def raknande(inn: BinaryIO, ut: BinaryIO, *argument: Any) -> None:
        riktiga(inn, ut, *argument)
        skrivna.append(Path(ut.name))

    monkeypatch.setattr(shutil, "copyfileobj", raknande)
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.ny_genre(NY)
    assert _genre_och_signatur(laten) == ([NY], [SIGNATURERNA[NY]])
    assert skrivna.count(laten) == 1


# --- Bekräftelsen --------------------------------------------------------------------------------


@i_appen
async def test_bekraftelsen_visar_mappen_och_tipset_innan_nagot_skrivs(
    laten: Path, sorterat: Path
) -> None:
    fore = laten.read_bytes()
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.byt_genre(NY)
        texten = anvandaren.bekraftelsens_text()
        assert laten.read_bytes() == fore
    for det_som_visas in (
        "House/Orkester",
        "skrivsätt",
        "bindestreck",
        "3 HIP-HOP",
        "Enter",
        "Esc",
    ):
        assert det_som_visas in texten
    assert KAN_FINNAS not in texten


@i_appen
async def test_esc_i_bekraftelsen_gar_tillbaka_till_genrevalet_med_texten_kvar(
    laten: Path, sorterat: Path
) -> None:
    fore = laten.read_bytes()
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.byt_genre(NY)
        assert anvandaren.bekraftelsen_ar_oppen()
        await anvandaren.tryck("escape")
        assert anvandaren.texten_i_valet() == NY
        await anvandaren.tryck("escape")
        assert not anvandaren.rutan_ar_oppen()
    assert laten.read_bytes() == fore


@i_appen
async def test_en_lat_som_redan_har_taggen_signeras_efter_bekraftelsen(
    laten: Path, sorterat: Path
) -> None:
    skriv_lat(laten, NY)
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.ny_genre(NY)
        assert _genre_och_signatur(laten) == ([NY], [SIGNATURERNA[NY]])
        await anvandaren.tryck("u")
    assert _genre_och_signatur(laten) == ([NY], [])


@i_appen
async def test_utan_sorterat_ar_ocksa_mappens_genrer_nya_och_rutan_sager_att_de_kan_finnas(
    laten: Path,
) -> None:
    skriv_lat(laten.with_name("annan.mp3"), NY)
    async with appen(laten.parent) as anvandaren:
        await anvandaren.sok("Fel tagg")
        await anvandaren.byt_genre(NY)
        assert KAN_FINNAS in anvandaren.bekraftelsens_text()
        await anvandaren.tryck("enter")
    assert _genre_och_signatur(laten) == ([NY], [SIGNATURERNA[NY]])


@pytest.mark.parametrize(
    "genretagg", [tagg for tagg, genre in GENRERNA.items() if tagg and not genre]
)
@i_appen
async def test_en_ny_tagg_som_inte_ar_siffror_blanksteg_och_text_gar_inte_att_skriva(
    laten: Path, sorterat: Path, genretagg: str
) -> None:
    fore = laten.read_bytes()
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.byt_genre(genretagg)
        texten = anvandaren.bekraftelsens_text()
        await anvandaren.tryck("enter")
        assert anvandaren.bekraftelsen_ar_oppen(), "Enter stängde rutan"
        await anvandaren.tryck("escape")
        assert anvandaren.texten_i_valet() == genretagg
    assert laten.read_bytes() == fore
    assert "siffr" in texten
    assert "Esc" in texten
    assert "Enter" not in texten


@pytest.mark.parametrize("genretagg", ["5 OTHER", "5  OTHER", "5 other"])
@i_appen
async def test_5_other_skrivs_utan_signatur_och_rutan_sager_att_den_aldrig_skapar_en_genre(
    laten: Path, sorterat: Path, genretagg: str
) -> None:
    satt_signaturen(laten, SIGNATURERNA[NY])
    async with appen(laten.parent, sorterat) as anvandaren:
        await anvandaren.byt_genre(genretagg)
        texten = anvandaren.bekraftelsens_text()
        await anvandaren.tryck("enter")
    assert "aldrig" in texten
    assert "Other" not in texten, "rutan visar en mapp"
    assert _genre_och_signatur(laten) == ([genretagg], [])
