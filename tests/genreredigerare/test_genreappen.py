# SPDX-License-Identifier: GPL-2.0-or-later
"""Listan, sökningen, markeringen, ändringarna och ångra i appen (T211, R25 punkt 7)."""

import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import genreredigerare as verktyget
import pytest
from genreapp import ARTIST, FIL, GENRE, TITEL, appen, i_appen
from genreljud import (
    LATARNA,
    MED_ID3,
    RADDADE,
    avbryt_skrivningarna,
    raddade_kopior,
    skriv_lat,
    vardet,
)
from mutagen.mp3 import MP3


def _genrerna(musik: Path, namnen: tuple[str, ...]) -> list[list[str]]:
    return [vardet(musik / namn, "genre") for namn in namnen]


@i_appen
async def test_listan_visar_ljudfilerna_i_mappen_och_undermapparna(musik: Path) -> None:
    (musik / "._v23.mp3").write_bytes(b"x")
    (musik / "text.txt").write_text("inte ljud")
    async with appen(musik) as anvandaren:
        assert sorted(anvandaren.kolumnen(FIL)) == sorted(LATARNA)


@i_appen
async def test_en_trasig_fil_visas_med_felet_och_gar_inte_att_markera(tmp_path: Path) -> None:
    skriv_lat(tmp_path / "musik/hel.mp3")
    (tmp_path / "musik/trasig.mp3").write_bytes(b"inte ljud" * 50)
    async with appen(tmp_path / "musik") as anvandaren:
        await anvandaren.tryck("a")
        hel, trasig = anvandaren.raderna()
    assert (hel[0], hel[FIL]) == ("●", "hel.mp3")
    assert (trasig[0], trasig[FIL]) == ("", "trasig.mp3")
    assert trasig[GENRE].startswith("FEL: ")


@i_appen
async def test_en_ny_genre_skrivs_pa_alla_markerade_och_gar_att_angra(musik: Path) -> None:
    async with appen(musik) as anvandaren:
        await anvandaren.tryck("slash", *"ture")
        await anvandaren.tryck("enter")
        assert sorted(anvandaren.kolumnen(FIL)) == sorted(MED_ID3)
        await anvandaren.tryck("a")
        await anvandaren.ny_genre("1 NYTT")
        assert _genrerna(musik, MED_ID3) == [["1 NYTT"]] * 4
        assert vardet(musik / "f.flac", "genre") == ["Pop", "Disco"]
        await anvandaren.tryck("u")
        assert _genrerna(musik, MED_ID3) == [["[House]"]] * 4


@i_appen
async def test_utan_markering_andras_bara_laten_under_markoren(musik: Path) -> None:
    async with appen(musik) as anvandaren:
        await anvandaren.sok("v24")
        await anvandaren.ny_genre("2 POP")
        assert anvandaren.kolumnen(GENRE) == ["2 POP"]
    assert vardet(musik / "under/v24.mp3", "genre") == ["2 POP"]
    assert vardet(musik / "v23.mp3", "genre") == ["[House]"]


@dataclass(frozen=True)
class Textbyte:
    """Tangenten som öppnar rutan, fältet, dess kolumn i listan och texten som skrivs."""

    tangent: str
    falt: str
    kolumn: int
    texten: str
    vardena: list[str]


NY_TITEL = Textbyte("t", "titel", TITEL, "Ny titel", ["Ny titel"])
NYA_ARTISTER = Textbyte(
    "r", "artist", ARTIST, "Stig Spigg; Ture Turbot", ["Stig Spigg", "Ture Turbot"]
)


@pytest.mark.parametrize("byte", [NY_TITEL, NYA_ARTISTER], ids=["titel", "artist"])
@i_appen
async def test_titel_och_artist_andras_pa_en_lat_och_gar_att_angra(
    musik: Path, byte: Textbyte
) -> None:
    fil = musik / "v23.mp3"
    fore = vardet(fil, byte.falt)
    async with appen(musik) as anvandaren:
        await anvandaren.sok("v23")
        await anvandaren.tryck(byte.tangent)
        await anvandaren.skriv(byte.texten)
        assert vardet(fil, byte.falt) == byte.vardena
        assert anvandaren.kolumnen(byte.kolumn) == [", ".join(byte.vardena)]
        await anvandaren.tryck("u")
        assert vardet(fil, byte.falt) == fore


@i_appen
async def test_en_tom_artist_skrivs_inte(musik: Path) -> None:
    fore = (musik / "v23.mp3").read_bytes()
    async with appen(musik) as anvandaren:
        await anvandaren.sok("v23")
        await anvandaren.tryck("r")
        await anvandaren.skriv("   ")
        assert not anvandaren.rutan_ar_oppen()
    assert (musik / "v23.mp3").read_bytes() == fore


@i_appen
async def test_titeln_andras_bara_pa_en_lat_i_taget(musik: Path) -> None:
    async with appen(musik) as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.tryck("t")
        assert not anvandaren.rutan_ar_oppen()


@i_appen
async def test_esc_stanger_genrevalet_utan_att_skriva(musik: Path) -> None:
    fore = (musik / "v23.mp3").read_bytes()
    async with appen(musik) as anvandaren:
        await anvandaren.sok("v23")
        await anvandaren.tryck("g")
        assert anvandaren.rutan_ar_oppen()
        await anvandaren.tryck("escape")
        assert not anvandaren.rutan_ar_oppen()
    assert (musik / "v23.mp3").read_bytes() == fore


@i_appen
async def test_sokningen_hittar_en_lat_pa_dess_andra_genre(musik: Path) -> None:
    assert vardet(musik / "f.flac", "genre") == ["Pop", "Disco"]
    async with appen(musik) as anvandaren:
        await anvandaren.sok("disco")
        assert anvandaren.kolumnen(FIL) == ["f.flac"]


@i_appen
async def test_vansterlistan_valjer_latarna_med_genren(musik: Path) -> None:
    async with appen(musik) as anvandaren:
        anvandaren.sidan().highlighted = anvandaren.sidans_rader().index("[House]  (4)")
        anvandaren.sidan().focus()
        await anvandaren.tryck("enter")
        assert anvandaren.kolumnen(GENRE) == ["[House]"] * 4
        await anvandaren.tryck("space")
        assert anvandaren.antal_markerade() == 1


# --- Ångra som misslyckas ------------------------------------------------------------------------


@i_appen
async def test_angra_gar_att_gora_om_for_filen_som_misslyckades(tmp_path: Path) -> None:
    mapp = tmp_path / "musik"
    hel, borta = skriv_lat(mapp / "a.mp3"), skriv_lat(mapp / "b.mp3")
    async with appen(mapp) as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.ny_genre("1 NYTT")
        borta.rename(tmp_path / "undan.mp3")
        await anvandaren.tryck("u")
        assert vardet(hel, "genre") == ["[House]"]
        (tmp_path / "undan.mp3").rename(borta)
        assert vardet(borta, "genre") == ["1 NYTT"]
        aterstalld = hel.stat().st_mtime_ns
        await anvandaren.tryck("u")
        assert vardet(borta, "genre") == ["[House]"]
        assert hel.stat().st_mtime_ns == aterstalld, "den återställda filen skrevs en gång till"


# --- En låt som inte gick att återställa ---------------------------------------------------------

ETT_DYGN = 24 * 3600


@i_appen
async def test_felet_om_en_raddad_kopia_visas_fore_andra_fel_och_ligger_kvar(
    tmp_path: Path, hemmet: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sex andra filer fallerar före den skadade."""
    mapp = tmp_path / "musik"
    borta = [skriv_lat(mapp / f"borta{nummer}.mp3") for nummer in range(6)]
    avbryt_skrivningarna(monkeypatch, skriv_lat(mapp / "skadad.mp3"), antal=2)
    async with appen(mapp) as anvandaren:
        for fil in borta:
            fil.unlink()
        await anvandaren.tryck("a")
        await anvandaren.ny_genre("1 NYTT")
        felen = [m for m in anvandaren.meddelandena() if m.severity == "error"]
    assert str(hemmet / RADDADE) in felen[0].message
    assert felen[0].message.startswith("skadad.mp3")
    assert felen[0].timeout >= ETT_DYGN
    assert "borta0.mp3" in "".join(fel.message for fel in felen)


@i_appen
async def test_en_skadad_lat_ar_markt_och_gar_inte_att_andra(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fil = skriv_lat(tmp_path / "musik/a.mp3")
    avbryt_skrivningarna(monkeypatch, fil, antal=2)
    async with appen(tmp_path / "musik") as anvandaren:
        await anvandaren.ny_genre("1 NYTT")
        skadad = fil.read_bytes()
        assert "skadad" in anvandaren.kolumnen(GENRE)[0]
        for tangent in ("g", "t", "r"):
            await anvandaren.tryck(tangent)
            assert not anvandaren.rutan_ar_oppen(), tangent
        await anvandaren.tryck("a")
        assert anvandaren.antal_markerade() == 0
    assert fil.read_bytes() == skadad


@i_appen
async def test_ett_nytt_angra_hoppar_over_en_skadad_lat(
    tmp_path: Path, hemmet: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    hel, fil = skriv_lat(tmp_path / "musik/a.mp3"), skriv_lat(tmp_path / "musik/b.mp3")
    async with appen(tmp_path / "musik") as anvandaren:
        await anvandaren.tryck("a")
        await anvandaren.ny_genre("1 NYTT")
        avbryt_skrivningarna(monkeypatch, fil, antal=2)
        await anvandaren.tryck("u")
        assert vardet(hel, "genre") == ["[House]"]
        skadad = fil.read_bytes()
        assert len(raddade_kopior(hemmet)) == 1
        await anvandaren.tryck("u")
    assert fil.read_bytes() == skadad
    assert len(raddade_kopior(hemmet)) == 1


# --- Avslut --------------------------------------------------------------------------------------


@pytest.fixture
def trog_skrivning(monkeypatch: pytest.MonkeyPatch) -> threading.Event:
    """Filerna går inte att spara förrän provet släpper dem."""
    slapp, riktiga = threading.Event(), MP3.save

    def vantande(ljud: MP3, *argument: Any, **namngivna: Any) -> None:
        slapp.wait(10)
        riktiga(ljud, *argument, **namngivna)

    monkeypatch.setattr(MP3, "save", vantande)
    return slapp


@pytest.mark.parametrize("tangent", ["q", "ctrl+q"])
@i_appen
async def test_appen_avslutas_forst_nar_filerna_ar_skrivna(
    tmp_path: Path, trog_skrivning: threading.Event, tangent: str
) -> None:
    fil = _skriv_lat_utan_att_vanta(tmp_path / "musik/a.mp3", trog_skrivning)
    async with appen(tmp_path / "musik") as anvandaren:
        await anvandaren.byt_genre("1 NYTT")
        assert anvandaren.bekraftelsen_ar_oppen()
        await anvandaren.pilot.press("enter")
        await anvandaren.tills(lambda: "Skriver" in anvandaren.statusen())
        await anvandaren.pilot.press(tangent)
        igang_under_skrivningen = anvandaren.ar_igang()
        trog_skrivning.set()
        assert igang_under_skrivningen
        await anvandaren.lugn()
        assert vardet(fil, "genre") == ["1 NYTT"]
        await anvandaren.pilot.press(tangent)
        assert not anvandaren.ar_igang()


def _skriv_lat_utan_att_vanta(fil: Path, trog_skrivning: threading.Event) -> Path:
    """Skapar låten innan sparandet görs trögt."""
    trog_skrivning.set()
    skriv_lat(fil)
    trog_skrivning.clear()
    return fil


# --- Texten i rutan ------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("namn", "falt", "vardena", "forslaget"),
    [
        ("01 Natt (Remix).wav", verktyget.TITEL, [], "Natt (Remix)"),
        ("1-01 Natt.mp3", verktyget.TITEL, [""], "Natt"),
        ("Natt.wav", verktyget.TITEL, [], "Natt"),
        ("01 Natt.wav", verktyget.TITEL, ["99 X"], "99 X"),
        ("01 N.mp3", verktyget.ARTIST, [], ""),
    ],
)
def test_rutan_foreslar_en_titel_som_saknas_ur_filnamnet(
    namn: str, falt: verktyget.Falt, vardena: list[str], forslaget: str
) -> None:
    assert verktyget.forslag(verktyget.Lat(Path(namn), {falt: vardena}), falt) == forslaget


@pytest.mark.parametrize(
    ("fore", "texten", "efter"),
    [
        pytest.param(["A"], " B; C ", ["B; C"], id="ett varde delas inte"),
        pytest.param(["A", "B"], "A; C;", ["A", "C"], id="flera varden delas"),
    ],
)
def test_texten_delas_bara_nar_faltet_redan_har_flera_varden(
    fore: list[str], texten: str, efter: list[str]
) -> None:
    laten = verktyget.Lat(Path("a"), {verktyget.ARTIST: fore})
    assert verktyget.tolka(laten, verktyget.ARTIST, texten) == efter
