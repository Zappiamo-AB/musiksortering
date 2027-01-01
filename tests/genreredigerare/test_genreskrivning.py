# SPDX-License-Identifier: GPL-2.0-or-later
"""Bara det valda fältet ändras, och en kopia som inte håller lämnar originalet orört (T211, R25
punkt 7)."""

import os
import shutil
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any, BinaryIO

import genreredigerare as verktyget
import pytest
from genreljud import (
    LATARNA,
    MED_ID3,
    MED_SERATO,
    RADDADE,
    avbryt_skrivningarna,
    id3_versionen,
    ljudet,
    ovriga_falt,
    raddade_kopior,
    seratos_falt,
    skriv_lat,
    tonen,
    vardet,
)
from mutagen.mp3 import MP3

FALTEN = {
    "genre": verktyget.GENRE,
    "titel": verktyget.TITEL,
    "artist": verktyget.ARTIST,
}
NYA_VARDEN = {
    "genre": ["2 RADIO 80s & Åäö"],
    "titel": ["Åäö (Remix); & 'x'"],
    "artist": ["Åäö (Remix); & 'x'"],
}
varje_lat = pytest.mark.parametrize("namn", LATARNA)
varje_falt = pytest.mark.parametrize("falt", FALTEN)


def _andra(fil: Path, falt: str) -> list[str]:
    """Skriver det nya värdet och svarar med värdena som filen hade före."""
    return verktyget.andra(fil, FALTEN[falt], NYA_VARDEN[falt])


@varje_falt
@varje_lat
def test_bara_det_valda_faltet_andras(musik: Path, namn: str, falt: str) -> None:
    fil = musik / namn
    ovriga = ovriga_falt(fil, falt)
    _andra(fil, falt)
    assert vardet(fil, falt) == NYA_VARDEN[falt]
    assert ovriga_falt(fil, falt) == ovriga


@varje_falt
@varje_lat
def test_ljudet_ar_detsamma_efter_andringen(musik: Path, namn: str, falt: str) -> None:
    fil = musik / namn
    fore = ljudet(fil)
    _andra(fil, falt)
    assert ljudet(fil) == fore


@varje_falt
@pytest.mark.parametrize("namn", MED_SERATO)
def test_seratos_falt_ar_detsamma_efter_andringen(musik: Path, namn: str, falt: str) -> None:
    fil = musik / namn
    fore = seratos_falt(fil)
    _andra(fil, falt)
    assert seratos_falt(fil) == fore


@varje_falt
@pytest.mark.parametrize("namn", MED_ID3)
def test_id3_versionen_behalls(musik: Path, namn: str, falt: str) -> None:
    fil = musik / namn
    fore = id3_versionen(fil)
    _andra(fil, falt)
    assert id3_versionen(fil) == fore == (2, 4 if "v24" in namn else 3, 0)


@varje_falt
@varje_lat
def test_vardena_fore_andringen_gar_att_skriva_tillbaka(musik: Path, namn: str, falt: str) -> None:
    fil = musik / namn
    fore, ovriga, ljud = vardet(fil, falt), ovriga_falt(fil, falt), ljudet(fil)
    svaret = _andra(fil, falt)
    assert svaret == fore
    verktyget.andra(fil, FALTEN[falt], svaret)
    assert vardet(fil, falt) == fore
    assert ovriga_falt(fil, falt) == ovriga
    assert ljudet(fil) == ljud


@varje_lat
def test_filen_ar_samma_fil_efter_andringen(musik: Path, namn: str) -> None:
    """Google Drive ska se en ändring och inte en ny fil."""
    fil = musik / namn
    fore = fil.stat().st_ino
    _andra(fil, "genre")
    assert fil.stat().st_ino == fore


# --- Taggar som andra program har skrivit --------------------------------------------------------


def _ramen(namn: str, text: bytes) -> bytes:
    """En ram i ID3v2.2 (namn med tre tecken) eller ID3v2.3 (fyra)."""
    if len(namn) == 3:
        return namn.encode() + len(text).to_bytes(3) + text
    return namn.encode() + len(text).to_bytes(4) + b"\0\0" + text


def _mp3_med_ramar(fil: Path, version: int, *ramar: bytes) -> Path:
    """En MP3 med en tagg som är skriven byte för byte."""
    innehallet = b"".join(ramar) + b"\0" * 100
    langden = bytes([0, 0, len(innehallet) >> 7, len(innehallet) & 127])
    fil.write_bytes(b"ID3" + bytes([version, 0, 0]) + langden + innehallet + tonen(".mp3"))
    return fil


def test_id3v23_med_utf8_gar_att_andra(tmp_path: Path) -> None:
    """Otillåtet men vanligt."""
    fil = _mp3_med_ramar(tmp_path / "utf8.mp3", 3, _ramen("TIT2", "\x03Är".encode()))
    _andra(fil, "genre")
    assert vardet(fil, "genre") == NYA_VARDEN["genre"]
    assert vardet(fil, "titel") == ["Är"]


def test_ett_tomt_textfalt_hindrar_inte_andringen(tmp_path: Path) -> None:
    tom_kompositor = _ramen("TCOM", b"\1\xff\xfe")
    fil = _mp3_med_ramar(tmp_path / "tom.mp3", 3, _ramen("TIT2", b"\0Slut"), tom_kompositor)
    _andra(fil, "genre")
    assert vardet(fil, "genre") == NYA_VARDEN["genre"]
    assert vardet(fil, "titel") == ["Slut"]
    assert ljudet(fil) == tonen(".mp3")


def test_ett_okant_falt_i_id3v22_nekas_och_filen_ar_orord(tmp_path: Path) -> None:
    okant = _ramen("XYZ", b"\0hej")
    fil = _mp3_med_ramar(tmp_path / "okand.mp3", 2, _ramen("TT2", b"\0Slut"), okant)
    fore = fil.read_bytes()
    with pytest.raises(verktyget.Taggfel, match=r"\(XYZ\)"):
        _andra(fil, "genre")
    assert fil.read_bytes() == fore


# --- Kontrollen av kopian ------------------------------------------------------------------------

Sparandet = Callable[..., None]
RIKTIGA_SPARANDET: Sparandet = MP3.save


def _tappar_cue_points(ljud: MP3, *argument: Any, **namngivna: Any) -> None:
    ljud.tags.delall("GEOB")
    RIKTIGA_SPARANDET(ljud, *argument, **namngivna)


def _skriver_ingenting(_ljud: MP3, *_argument: Any, **_namngivna: Any) -> None:
    """Som om bytet inte gick fram till filen."""


def _forlanger_ljudet(ljud: MP3, *argument: Any, **namngivna: Any) -> None:
    RIKTIGA_SPARANDET(ljud, *argument, **namngivna)
    with Path(ljud.filename).open("ab") as fil:
        fil.write(tonen(".mp3"))


@pytest.mark.parametrize(
    "sparandet",
    [
        pytest.param(_tappar_cue_points, id="ett annat falt forsvinner"),
        pytest.param(_skriver_ingenting, id="faltet far inte vardet"),
        pytest.param(_forlanger_ljudet, id="ljudets langd andras"),
    ],
)
def test_originalet_ar_orort_nar_kontrollen_av_kopian_fallerar(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, sparandet: Sparandet
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    fore = fil.read_bytes()
    monkeypatch.setattr(MP3, "save", sparandet)
    with pytest.raises(verktyget.Taggfel):
        _andra(fil, "genre")
    assert fil.read_bytes() == fore


# --- Skrivningen av originalet -------------------------------------------------------------------


@pytest.mark.parametrize("felet", [OSError("disken är full"), KeyboardInterrupt()], ids=repr)
def test_originalet_ar_tillbaka_nar_skrivningen_avbryts_mitt_i(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, felet: BaseException
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    fore, riktiga = fil.read_bytes(), shutil.copyfileobj
    halvskrivna: list[bytes] = []

    def avbruten(inn: BinaryIO, ut: BinaryIO, *argument: Any) -> None:
        """Avbryter den första skrivningen av originalet. Kopiorna och återställningen går fram."""
        if halvskrivna or Path(ut.name) != fil:
            riktiga(inn, ut, *argument)
            return
        ut.write(inn.read()[: len(fore) // 2])
        ut.flush()
        halvskrivna.append(fil.read_bytes())
        raise felet

    monkeypatch.setattr(shutil, "copyfileobj", avbruten)
    with pytest.raises(type(felet)) as fangat:
        _andra(fil, "genre")
    assert fangat.value is felet
    assert len(halvskrivna) == 1
    assert halvskrivna[0] != fore, "provet hann inte skada originalet"
    assert fil.read_bytes() == fore


@pytest.mark.parametrize(
    "den_andres",
    [
        pytest.param(lambda fore: fore + tonen(".mp3"), id="en annan storlek"),
        pytest.param(lambda fore: fore[:-1] + bytes([fore[-1] ^ 1]), id="samma storlek"),
    ],
)
def test_en_fil_som_nagot_annat_andrar_under_tiden_skrivs_inte_over(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, den_andres: Callable[[bytes], bytes]
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    innehallet = den_andres(fil.read_bytes())
    senare = fil.stat().st_mtime_ns + 10**9

    def sparar_medan_filen_andras(ljud: MP3, *argument: Any, **namngivna: Any) -> None:
        RIKTIGA_SPARANDET(ljud, *argument, **namngivna)
        fil.write_bytes(innehallet)
        os.utime(fil, ns=(senare, senare))

    monkeypatch.setattr(MP3, "save", sparar_medan_filen_andras)
    with pytest.raises(verktyget.Taggfel):
        _andra(fil, "genre")
    assert fil.read_bytes() == innehallet


# --- Den orörda kopian ---------------------------------------------------------------------------


@pytest.fixture
def temp(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """En egen katalog för tillfälliga filer."""
    katalogen = tmp_path / "temp"
    katalogen.mkdir()
    monkeypatch.setattr(tempfile, "tempdir", str(katalogen))
    return katalogen


def test_den_ororda_kopian_finns_kvar_nar_aterstallningen_misslyckas(
    tmp_path: Path, temp: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    fore = fil.read_bytes()
    avbryt_skrivningarna(monkeypatch, fil, antal=2)
    with pytest.raises(Exception) as fangat:
        _andra(fil, "genre")
    assert fil.read_bytes() != fore, "provet skadade inte originalet"
    kopiorna = [f for f in tmp_path.rglob("*") if f.is_file() and f.read_bytes() == fore]
    assert kopiorna, "den orörda kopian är borta"
    assert [f for f in kopiorna if str(f) in str(fangat.value)], str(fangat.value)


def test_inga_filer_ligger_kvar_nar_aterstallningen_lyckas(
    tmp_path: Path, temp: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    fore = fil.read_bytes()
    avbryt_skrivningarna(monkeypatch, fil, antal=1)
    with pytest.raises(OSError, match="disken är full"):
        _andra(fil, "genre")
    assert fil.read_bytes() == fore
    assert list(temp.iterdir()) == []


def _skada(monkeypatch: pytest.MonkeyPatch, fil: Path) -> bytes:
    """Låter både skrivningen och återställningen misslyckas. Svarar med innehållet före."""
    fore = fil.read_bytes()
    with monkeypatch.context() as tillfalligt:
        avbryt_skrivningarna(tillfalligt, fil, antal=2)
        with pytest.raises(verktyget.Taggfel):
            _andra(fil, "genre")
    assert fil.read_bytes() != fore, "provet skadade inte originalet"
    return fore


def test_mappen_for_raddade_kopior_finns_inte_efter_en_lyckad_andring(
    tmp_path: Path, hemmet: Path
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    _andra(fil, "genre")
    assert vardet(fil, "genre") == NYA_VARDEN["genre"]
    assert not (hemmet / RADDADE).exists()


def test_en_tidigare_raddad_kopia_ligger_kvar_efter_en_lyckad_andring(
    tmp_path: Path, hemmet: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fore = _skada(monkeypatch, skriv_lat(tmp_path / "skadad.mp3"))
    _andra(skriv_lat(tmp_path / "hel.mp3"), "genre")
    assert raddade_kopior(hemmet) == [fore]


def test_tva_raddade_kopior_av_samma_fil_skriver_inte_over_varandra(
    tmp_path: Path, hemmet: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fil = tmp_path / "lat.mp3"
    forsta = _skada(monkeypatch, skriv_lat(fil, "[House]"))
    andra = _skada(monkeypatch, skriv_lat(fil, "[Disco]"))
    assert forsta != andra
    assert sorted(raddade_kopior(hemmet)) == sorted([forsta, andra])


def test_en_skrivskyddad_fil_ger_ett_vanligt_fel_och_ingen_raddad_kopia(
    tmp_path: Path, hemmet: Path
) -> None:
    fil = skriv_lat(tmp_path / "lat.mp3")
    fore = fil.read_bytes()
    fil.chmod(0o444)
    with pytest.raises(Exception) as fangat:
        _andra(fil, "genre")
    assert not isinstance(fangat.value, verktyget.Aterstallningsfel)
    assert fil.read_bytes() == fore
    assert raddade_kopior(hemmet) == []
