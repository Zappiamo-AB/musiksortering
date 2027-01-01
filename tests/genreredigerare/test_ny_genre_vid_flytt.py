# SPDX-License-Identifier: GPL-2.0-or-later
"""En flytt till Osorterat av en låt vars genre inte finns visar först en ruta (T233, FR-016c och
R26 punkt 9 i specs/002-sortering)."""

import re
from pathlib import Path

import pytest
from genreapp import Anvandaren, appen, i_appen
from genrefacit import SIGNATURERNA
from genreljud import (
    avbryt_skrivningarna,
    satt_signaturen,
    signaturen,
    skriv_flera_genrer,
    skriv_lat,
    ta_bort_titeln,
    vardet,
)

MANUELL = "Manuell hantering"
NY, NY_MAPP = "1 HOUSE ORKESTER", "House/Orkester"
ANNAN_NY, ANNAN_NY_MAPP = "4 LOUNGE KVÄLL", "Lounge/Kväll"
KAND = "2 DANCE"
INGEN_GENRE = "Deep House"
Laget = dict[str, tuple[list[str], list[str]]]


@pytest.fixture
def enhet(tmp_path: Path) -> Path:
    """En delad enhet med en enda genre i Sorterat och en tom mapp Osorterat."""
    rot = tmp_path / "enhet"
    skriv_lat(rot / "Sorterat/Dance/s.mp3", KAND)
    (rot / "Osorterat").mkdir()
    return rot


def _i_manuell(enhet: Path, namn: str, genretagg: str, signatur: str = "") -> Path:
    fil = skriv_lat(enhet / MANUELL / namn, genretagg)
    if signatur:
        satt_signaturen(fil, signatur)
    return fil


def _flera_i_manuell(enhet: Path, genretaggarna: list[str]) -> None:
    for nummer, genretagg in enumerate(genretaggarna):
        _i_manuell(enhet, f"lat{nummer}.mp3", genretagg)


def _appen(enhet: Path):
    """Appen på Manuell hantering, med Sorterat läst."""
    return appen(enhet / MANUELL, enhet / "Sorterat")


def _filerna(enhet: Path) -> dict[str, bytes]:
    return {str(fil.relative_to(enhet)): fil.read_bytes() for fil in enhet.rglob("*.mp3")}


def _laget(enhet: Path) -> Laget:
    """Platsen, genren och signaturen för varje låt i enheten."""
    return {
        str(fil.relative_to(enhet)): (vardet(fil, "genre"), signaturen(fil))
        for fil in enhet.rglob("*.mp3")
    }


def _alla_i_osorterat(filerna: dict[str, bytes]) -> dict[str, bytes]:
    return {namn.replace(MANUELL, "Osorterat"): data for namn, data in filerna.items()}


async def _flytta_alla(anvandaren: Anvandaren) -> None:
    await anvandaren.tryck("a")
    await anvandaren.tryck("o")


async def _skapa_genren_och_flytta_alla(anvandaren: Anvandaren) -> None:
    await _flytta_alla(anvandaren)
    assert anvandaren.rutan_ar_oppen(), "ingen ruta visas"
    await anvandaren.tryck("enter")
    assert not anvandaren.rutan_ar_oppen(), "rutan är kvar efter Enter"


# --- Rutan för en ny genre -----------------------------------------------------------------------


@i_appen
async def test_rutan_visar_taggen_mappen_och_valen_innan_nagot_andras(enhet: Path) -> None:
    _i_manuell(enhet, "lat.mp3", "1 HOUSE SYMFONIORKESTER")
    fore = _filerna(enhet)
    async with _appen(enhet) as anvandaren:
        await anvandaren.tryck("o")
        assert anvandaren.rutans_rader() == [
            "1 HOUSE SYMFONIORKESTER finns inte i Sorterat än",
            "Mappen blir: Sorterat/House/Symfoniorkester",
            "Utan att genren skapas hamnar låten troligen i Manuell hantering igen.",
            "Enter skapa genren och flytta   f flytta ändå   Esc avbryt",
        ]
        assert _filerna(enhet) == fore


@i_appen
async def test_enter_signerar_laten_och_flyttar_den(enhet: Path) -> None:
    _i_manuell(enhet, "lat.mp3", NY)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
    assert _laget(enhet) == {
        "Sorterat/Dance/s.mp3": ([KAND], []),
        "Osorterat/lat.mp3": ([NY], [SIGNATURERNA[NY]]),
    }


@i_appen
async def test_signaturen_ar_skriven_nar_laten_flyttas(
    enhet: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Annars kan tjänsten hinna läsa låten i Osorterat utan signatur."""
    fil = _i_manuell(enhet, "lat.mp3", NY)
    riktiga, vid_flytten = Path.rename, []

    def granskad(fran: Path, till: Path) -> Path:
        if fran == fil:
            vid_flytten.append(signaturen(fran))
        return riktiga(fran, till)

    monkeypatch.setattr(Path, "rename", granskad)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
    assert vid_flytten == [[SIGNATURERNA[NY]]]


@pytest.mark.parametrize("genretagg", [NY, INGEN_GENRE, "5 OTHER"])
@i_appen
async def test_f_flyttar_utan_att_andra_filen(enhet: Path, genretagg: str) -> None:
    _i_manuell(enhet, "lat.mp3", genretagg)
    fore = _filerna(enhet)
    async with _appen(enhet) as anvandaren:
        await anvandaren.tryck("o")
        assert anvandaren.rutan_ar_oppen(), "ingen ruta visas"
        await anvandaren.tryck("f")
        assert not anvandaren.rutan_ar_oppen()
    assert _filerna(enhet) == _alla_i_osorterat(fore)


@pytest.mark.parametrize("genretagg", [NY, INGEN_GENRE])
@i_appen
async def test_esc_later_filerna_och_markeringarna_vara(enhet: Path, genretagg: str) -> None:
    _flera_i_manuell(enhet, [genretagg, genretagg, KAND])
    fore = _filerna(enhet)
    async with _appen(enhet) as anvandaren:
        await anvandaren.tryck("space", "space")
        raderna = anvandaren.raderna()
        assert anvandaren.antal_markerade() == 2
        await anvandaren.tryck("o")
        assert anvandaren.rutan_ar_oppen(), "ingen ruta visas"
        await anvandaren.tryck("escape")
        assert not anvandaren.rutan_ar_oppen()
        assert anvandaren.raderna() == raderna
        await anvandaren.tryck("o")
        assert anvandaren.rutan_ar_oppen(), "det går inte att försöka igen efter Esc"
    assert _filerna(enhet) == fore


@pytest.mark.parametrize("signatur", [SIGNATURERNA[ANNAN_NY], "v1:fel"])
@i_appen
async def test_en_signatur_som_inte_stammer_med_taggen_raknas_inte(
    enhet: Path, signatur: str
) -> None:
    _i_manuell(enhet, "lat.mp3", NY, signatur)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
    assert _laget(enhet)["Osorterat/lat.mp3"] == ([NY], [SIGNATURERNA[NY]])


@i_appen
async def test_enter_behaller_alla_genrer_och_signerar_den_forsta(enhet: Path) -> None:
    skriv_flera_genrer(enhet / MANUELL / "lat.mp3", [NY, KAND])
    fore = _laget(enhet)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
        assert _laget(enhet)["Osorterat/lat.mp3"] == ([NY, KAND], [SIGNATURERNA[NY]])
        await anvandaren.tryck("u")
    assert _laget(enhet) == fore


# --- Utan ruta -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("genretagg", "signatur", "sorterat"),
    [
        pytest.param(KAND, "", "Sorterat", id="genren finns i Sorterat"),
        pytest.param(NY, SIGNATURERNA[NY], "Sorterat", id="signerad fore starten"),
        pytest.param(NY, SIGNATURERNA[NY], None, id="signerad och Sorterat inte last"),
    ],
)
@i_appen
async def test_en_kand_genre_eller_en_signerad_lat_flyttas_utan_ruta(
    enhet: Path, genretagg: str, signatur: str, sorterat: str | None
) -> None:
    _i_manuell(enhet, "lat.mp3", genretagg, signatur)
    fore = _filerna(enhet)
    async with appen(enhet / MANUELL, sorterat and enhet / sorterat) as anvandaren:
        await anvandaren.tryck("o")
        assert not anvandaren.rutan_ar_oppen()
    assert _filerna(enhet) == _alla_i_osorterat(fore)


@i_appen
async def test_en_lat_som_signerades_i_samma_session_flyttas_utan_ruta(enhet: Path) -> None:
    _i_manuell(enhet, "lat.mp3", INGEN_GENRE)
    async with _appen(enhet) as anvandaren:
        await anvandaren.ny_genre(NY)
        await anvandaren.tryck("o")
        assert not anvandaren.rutan_ar_oppen()
    assert _laget(enhet)["Osorterat/lat.mp3"] == ([NY], [SIGNATURERNA[NY]])


# --- Flera låtar ---------------------------------------------------------------------------------


@i_appen
async def test_en_enda_ruta_visar_alla_nya_taggar_och_deras_mappar(enhet: Path) -> None:
    _flera_i_manuell(enhet, [NY, NY, ANNAN_NY, KAND])
    async with _appen(enhet) as anvandaren:
        await _flytta_alla(anvandaren)
        texten = "\n".join(anvandaren.rutans_rader())
    for det_som_visas in (NY, NY_MAPP, ANNAN_NY, ANNAN_NY_MAPP, MANUELL, "Enter", "Esc"):
        assert det_som_visas in texten
    assert KAND not in texten


@i_appen
async def test_rutan_visar_antalet_nar_de_nya_taggarna_ar_manga(enhet: Path) -> None:
    """Trettio låtar med var sin tagg, så att antalet låtar och taggar är detsamma."""
    _flera_i_manuell(enhet, [f"7 NY {yttre}{inre}" for yttre in "ABCDE" for inre in "FGHIJK"])
    async with _appen(enhet) as anvandaren:
        await _flytta_alla(anvandaren)
        texten = "\n".join(anvandaren.rutans_rader())
    assert re.search(r"\b30\b", texten)


@i_appen
async def test_enter_flyttar_alla_men_signerar_bara_de_nya_osignerade(enhet: Path) -> None:
    _flera_i_manuell(enhet, [NY, NY, ANNAN_NY])
    _i_manuell(enhet, "kand.mp3", KAND)
    _i_manuell(enhet, "signerad.mp3", NY, SIGNATURERNA[NY])
    fore = _alla_i_osorterat(_filerna(enhet))
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
    assert _laget(enhet) == {
        "Sorterat/Dance/s.mp3": ([KAND], []),
        "Osorterat/lat0.mp3": ([NY], [SIGNATURERNA[NY]]),
        "Osorterat/lat1.mp3": ([NY], [SIGNATURERNA[NY]]),
        "Osorterat/lat2.mp3": ([ANNAN_NY], [SIGNATURERNA[ANNAN_NY]]),
        "Osorterat/kand.mp3": ([KAND], []),
        "Osorterat/signerad.mp3": ([NY], [SIGNATURERNA[NY]]),
    }
    efter = _filerna(enhet)
    for orord in ("Osorterat/kand.mp3", "Osorterat/signerad.mp3"):
        assert efter[orord] == fore[orord], f"{orord} skrevs om"


# --- En tagg som inte kan bli en genre -----------------------------------------------------------


@pytest.mark.parametrize(
    "genretaggarna",
    [[INGEN_GENRE], ["5 OTHER"], ["5  other"], [NY, INGEN_GENRE], [NY, "5 OTHER"]],
    ids=" och ".join,
)
@i_appen
async def test_en_tagg_som_inte_kan_bli_en_genre_ger_bara_f_och_esc(
    enhet: Path, genretaggarna: list[str]
) -> None:
    _flera_i_manuell(enhet, genretaggarna)
    fore = _filerna(enhet)
    async with _appen(enhet) as anvandaren:
        await _flytta_alla(anvandaren)
        texten = "\n".join(anvandaren.rutans_rader())
        await anvandaren.tryck("enter")
        assert anvandaren.rutan_ar_oppen(), "Enter stängde rutan"
        assert _filerna(enhet) == fore
    assert genretaggarna[-1] in texten
    assert "f flytta ändå   Esc avbryt" in texten
    assert "Enter" not in texten
    assert re.search(r"\bg\b", texten), "rådet att byta genre med g saknas"


# --- Många taggar, varav någon inte kan bli en genre ---------------------------------------------

OMOJLIGA = ["Acid Jazz", "Deep House", "Italo Disco", "Nu Metal", "Trip Hop"]


def _talen(texten: str) -> list[str]:
    return re.findall(r"\b\d+\b", texten)


@i_appen
async def test_rutan_med_bara_antalet_namner_taggen_som_inte_kan_bli_en_genre(
    enhet: Path,
) -> None:
    """Fem låtar med fyra taggar."""
    _flera_i_manuell(enhet, ["7 NY A", "7 NY B", "7 NY C", INGEN_GENRE, INGEN_GENRE])
    fore = _filerna(enhet)
    async with _appen(enhet) as anvandaren:
        await _flytta_alla(anvandaren)
        raderna = anvandaren.rutans_rader()
        await anvandaren.tryck("enter")
        assert anvandaren.rutan_ar_oppen(), "Enter stängde rutan"
        assert _filerna(enhet) == fore
    assert "Kan inte bli en genre: Deep House" in raderna
    assert "f flytta ändå   Esc avbryt" in raderna
    texten = "\n".join(raderna)
    assert "Enter" not in texten
    assert {"5", "4"} <= set(_talen(texten))


@i_appen
async def test_rutan_namner_hogst_tre_omojliga_taggar_och_sedan_antalet_resten(
    enhet: Path,
) -> None:
    """Åtta låtar med sex taggar, varav fem omöjliga. Resten är två, och det talet är ensamt."""
    _flera_i_manuell(enhet, [*OMOJLIGA, "7 NY A", "7 NY A", "7 NY A"])
    async with _appen(enhet) as anvandaren:
        await _flytta_alla(anvandaren)
        texten = "\n".join(anvandaren.rutans_rader())
    namnda = [taggen for taggen in OMOJLIGA if taggen in texten]
    assert len(namnda) == 3, texten
    assert "2" in _talen(texten), "antalet resten saknas"


@i_appen
async def test_rutan_namner_precis_tre_omojliga_taggar_utan_nagon_rest(enhet: Path) -> None:
    _flera_i_manuell(enhet, [*OMOJLIGA[:3], "7 NY A"])
    async with _appen(enhet) as anvandaren:
        await _flytta_alla(anvandaren)
        raderna = anvandaren.rutans_rader()
    [raden] = [rad for rad in raderna if "Acid Jazz" in rad] or [""]
    assert [taggen for taggen in OMOJLIGA if taggen in raden] == OMOJLIGA[:3], raderna
    assert not _talen(raden), "raden har ett antal trots att alla nämns"
    assert "0" not in _talen("\n".join(raderna)), "resten är noll och ska inte visas"


# --- Sorterat som inte är läst -------------------------------------------------------------------


@i_appen
async def test_utan_sorterat_ar_alla_taggar_nya_och_rutan_sager_det(enhet: Path) -> None:
    _i_manuell(enhet, "lat.mp3", NY)
    async with appen(enhet / MANUELL) as anvandaren:
        await anvandaren.tryck("o")
        texten = "\n".join(anvandaren.rutans_rader())
        await anvandaren.tryck("enter")
    assert NY in texten
    assert "inte läst" in texten
    assert _laget(enhet)["Osorterat/lat.mp3"] == ([NY], [SIGNATURERNA[NY]])


# --- Låtar som inte går att signera eller flytta -------------------------------------------------


@i_appen
async def test_en_lat_som_inte_gar_att_signera_ligger_kvar_och_de_andra_flyttas(
    enhet: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _flera_i_manuell(enhet, [NY, NY])
    trasslig = _i_manuell(enhet, "a.mp3", NY)
    fore = trasslig.read_bytes()
    avbryt_skrivningarna(monkeypatch, trasslig, antal=1)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
        assert "a.mp3" in anvandaren.feltexten()
    assert trasslig.read_bytes() == fore
    assert _laget(enhet) == {
        "Sorterat/Dance/s.mp3": ([KAND], []),
        f"{MANUELL}/a.mp3": ([NY], []),
        "Osorterat/lat0.mp3": ([NY], [SIGNATURERNA[NY]]),
        "Osorterat/lat1.mp3": ([NY], [SIGNATURERNA[NY]]),
    }


def _latar_som_inte_gar_att_flytta(enhet: Path) -> None:
    """Båda har en ny tagg: en saknar titel, och en ligger utanför de flyttbara mapparna."""
    ta_bort_titeln(_i_manuell(enhet, "utan_titel.mp3", "8 SAKNAR TITEL"))
    skriv_lat(enhet / "Annan mapp/utanfor.mp3", "9 LIGGER UTANFÖR")


@i_appen
async def test_latar_som_inte_gar_att_flytta_raknas_inte_i_rutan(enhet: Path) -> None:
    _latar_som_inte_gar_att_flytta(enhet)
    _i_manuell(enhet, "lat.mp3", NY)
    vantat = _laget(enhet)
    del vantat[f"{MANUELL}/lat.mp3"]
    async with appen(enhet, enhet / "Sorterat") as anvandaren:
        await _flytta_alla(anvandaren)
        texten = "\n".join(anvandaren.rutans_rader())
        await anvandaren.tryck("enter")
        felen = anvandaren.feltexten()
    assert NY in texten
    assert "8 SAKNAR TITEL" not in texten
    assert "9 LIGGER UTANFÖR" not in texten
    assert "utan_titel.mp3" in felen
    assert "utanfor.mp3" in felen
    assert _laget(enhet) == vantat | {"Osorterat/lat.mp3": ([NY], [SIGNATURERNA[NY]])}


@i_appen
async def test_bara_latar_som_inte_gar_att_flytta_ger_fel_utan_ruta(enhet: Path) -> None:
    _latar_som_inte_gar_att_flytta(enhet)
    fore = _filerna(enhet)
    async with appen(enhet, enhet / "Sorterat") as anvandaren:
        await _flytta_alla(anvandaren)
        assert not anvandaren.rutan_ar_oppen()
        felen = anvandaren.feltexten()
    assert "utan_titel.mp3" in felen
    assert "utanfor.mp3" in felen
    assert _filerna(enhet) == fore


# --- Meddelandet när inget gick att göra ---------------------------------------------------------


def _nya_meddelanden(anvandaren: Anvandaren, antal_fore: int = 0) -> list[tuple[str, str]]:
    """Slaget och texten för meddelandena efter de första `antal_fore`."""
    return [(m.severity, m.message) for m in anvandaren.meddelandena()[antal_fore:]]


@i_appen
async def test_en_flytt_som_misslyckas_visar_bara_felet(enhet: Path) -> None:
    _i_manuell(enhet, "krock.mp3", KAND)
    skriv_lat(enhet / "Osorterat/krock.mp3", KAND)
    async with _appen(enhet) as anvandaren:
        await anvandaren.tryck("o")
        assert not anvandaren.rutan_ar_oppen()
        meddelandena = _nya_meddelanden(anvandaren)
    assert [slaget for slaget, _ in meddelandena] == ["error"], meddelandena
    assert "krock.mp3" in meddelandena[0][1]


@pytest.mark.parametrize(
    ("genretagg", "tangenterna"),
    [
        pytest.param(KAND, ["o"], id="bara flyttad"),
        pytest.param(NY, ["o", "enter"], id="signerad och flyttad"),
    ],
)
@i_appen
async def test_ett_angra_av_en_flytt_som_misslyckas_visar_bara_felet(
    enhet: Path, genretagg: str, tangenterna: list[str]
) -> None:
    _i_manuell(enhet, "lat.mp3", genretagg)
    async with _appen(enhet) as anvandaren:
        await anvandaren.tryck(*tangenterna)
        (enhet / "Osorterat/lat.mp3").rename(enhet / "Sorterat/Dance/lat.mp3")
        antal_fore = len(anvandaren.meddelandena())
        await anvandaren.tryck("u")
        meddelandena = _nya_meddelanden(anvandaren, antal_fore)
    assert [slaget for slaget, _ in meddelandena] == ["error"], meddelandena
    assert "lat.mp3" in meddelandena[0][1]


@i_appen
async def test_en_ren_skrivning_som_misslyckas_visar_noll_andrade_och_felet(enhet: Path) -> None:
    fil = _i_manuell(enhet, "lat.mp3", INGEN_GENRE)
    async with _appen(enhet) as anvandaren:
        fil.unlink()
        await anvandaren.byt_genre(KAND)
        meddelandena = _nya_meddelanden(anvandaren)
    assert ("information", "0 ändrade") in meddelandena
    assert [slaget for slaget, _ in meddelandena].count("error") == 1


# --- Ångra ---------------------------------------------------------------------------------------


@i_appen
async def test_ett_enda_angra_tar_tillbaka_flytten_och_signaturen(enhet: Path) -> None:
    """Också signaturen som inte gällde kommer tillbaka, och rutan visas igen vid nästa flytt."""
    _flera_i_manuell(enhet, [NY, ANNAN_NY, KAND])
    _i_manuell(enhet, "ogiltig.mp3", NY, "v1:fel")
    fore = _laget(enhet)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
        assert _laget(enhet) != fore
        await anvandaren.tryck("u")
        assert _laget(enhet) == fore
        await _flytta_alla(anvandaren)
        assert anvandaren.rutan_ar_oppen(), "låtarna räknas som signerade efter ångra"


@pytest.mark.parametrize("ovriga", [[], [NY]], ids=["ensam", "med en som flyttas"])
@i_appen
async def test_ett_enda_angra_tar_tillbaka_signaturen_ocksa_nar_flytten_misslyckades(
    enhet: Path, ovriga: list[str]
) -> None:
    _flera_i_manuell(enhet, ovriga)
    _i_manuell(enhet, "krock.mp3", NY)
    skriv_lat(enhet / "Osorterat/krock.mp3", KAND)
    fore = _laget(enhet)
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
        assert "krock.mp3" in anvandaren.feltexten()
        assert f"{MANUELL}/krock.mp3" in _laget(enhet)
        await anvandaren.tryck("u")
    assert _laget(enhet) == fore


@i_appen
async def test_angra_gar_att_gora_om_for_en_signerad_lat_som_inte_gick_att_flytta_tillbaka(
    enhet: Path,
) -> None:
    _flera_i_manuell(enhet, [NY, NY])
    fore = _laget(enhet)
    krocken = enhet / MANUELL / "lat0.mp3"
    async with _appen(enhet) as anvandaren:
        await _skapa_genren_och_flytta_alla(anvandaren)
        skriv_lat(krocken, KAND)
        await anvandaren.tryck("u")
        assert vardet(krocken, "genre") == [KAND], "en annan fil skrevs över"
        krocken.unlink()
        await anvandaren.tryck("u")
    assert _laget(enhet) == fore
