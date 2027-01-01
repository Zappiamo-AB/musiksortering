# SPDX-License-Identifier: GPL-2.0-or-later
"""Påhittade låtar för genreredigerarens prov, och en egen läsning av taggarna och ljudet.

Tonerna i `ljud/` är korta sinustoner utan taggar, skapade en gång med ffmpeg. Proven taggar
kopior av dem med mutagen. Läsningen här använder inte verktygets egna funktioner, så att ett fel
i dem inte döljer sig själv.
"""

import shutil
from collections.abc import Callable
from io import BytesIO
from pathlib import Path
from typing import Any, BinaryIO

import mutagen
import pytest
from mutagen.aiff import AIFF
from mutagen.flac import FLAC, Picture
from mutagen.id3 import APIC, GEOB, ID3, TCON, TDRC, TIT2, TPE1, TXXX
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4, MP4FreeForm
from mutagen.ogg import OggPage
from mutagen.oggvorbis import OggVorbis
from mutagen.wave import WAVE

TONERNA = Path(__file__).resolve().parent / "ljud"
CUE_POINTS = bytes(range(256)) * 20
# Under hemkatalogen (R25 punkt 7).
RADDADE = ".local/state/genreredigerare/raddade"
SERATO_I_ID3 = "GEOB:Serato Markers2"
SERATO_I_MP4 = "----:com.serato.dj:markersv2"
SERATO_I_VORBIS = "serato_markers_v2"

ID3_KLASSERNA = {".mp3": MP3, ".aiff": AIFF, ".wav": WAVE}
ID3_NAMNEN = {"genre": "TCON", "titel": "TIT2", "artist": "TPE1"}
MP4_NAMNEN = {"genre": "\xa9gen", "titel": "\xa9nam", "artist": "\xa9ART"}
VORBIS_NAMNEN = {"genre": "genre", "titel": "title", "artist": "artist"}

# Signaturens fält (R26 punkt 2 i specs/002-sortering).
SIGNATUR_I_ID3 = "TXXX:MUSIKSORTERING_GENRE"
SIGNATUR_I_MP4 = "----:se.zappiamo:MUSIKSORTERING_GENRE"
SIGNATUR_I_VORBIS = "musiksortering_genre"


# --- Låtarna -------------------------------------------------------------------------------------


def tonen(andelsen: str) -> bytes:
    """Tonen i formatet, utan taggar."""
    return (TONERNA / f"ton{andelsen}").read_bytes()


def skriv_ton(fil: Path) -> Path:
    """Skriver en kopia av tonen i formatet som filens namn anger."""
    fil.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(TONERNA / f"ton{fil.suffix}", fil)
    return fil


def tagga_id3(fil: Path, version: int, genre: str = "[House]") -> Path:
    """Två artister, en titel, en genre, ett datum, en bild och Seratos cue points."""
    ljud = ID3_KLASSERNA[fil.suffix](fil)
    ljud.add_tags()
    for ram in (
        GEOB(
            encoding=0,
            mime="application/octet-stream",
            filename="",
            desc="Serato Markers2",
            data=CUE_POINTS,
        ),
        TPE1(encoding=1, text=["Ture Turbot", "Stig Spigg"]),
        TIT2(encoding=1, text=["Åska"]),
        TCON(encoding=1, text=[genre]),
        TDRC(encoding=0, text=["2014-05-06"]),
        APIC(encoding=0, mime="image/png", type=3, desc="", data=b"x" * 500),
    ):
        ljud.tags.add(ram)
    if version == 3:
        ljud.tags.update_to_v23()
    ljud.save(v2_version=version, v23_sep=None)
    return fil


def skriv_lat(fil: Path, genre: str = "[House]") -> Path:
    """En MP3 med ID3v2.3, som de flesta låtarna har."""
    return tagga_id3(skriv_ton(fil), 3, genre)


def skriv_flera_genrer(fil: Path, genrer: list[str]) -> Path:
    """En MP3 med flera värden i genrefältet, i den ordningen."""
    skriv_lat(fil)
    taggarna = ID3(fil, v2_version=3)
    taggarna.add(TCON(encoding=1, text=genrer))
    taggarna.save(v2_version=3, v23_sep=None)
    return fil


def satt_signaturen(fil: Path, signatur: str) -> None:
    """Skriver signaturens fält i en MP3 med ID3v2.3, utan att ändra något annat."""
    taggarna = ID3(fil, v2_version=3)
    taggarna.add(TXXX(encoding=1, desc="MUSIKSORTERING_GENRE", text=[signatur]))
    taggarna.save(v2_version=3, v23_sep=None)


def ta_bort_titeln(fil: Path) -> None:
    """Tar bort titeln i en MP3 med ID3v2.3, utan att ändra något annat."""
    taggarna = ID3(fil, v2_version=3)
    taggarna.delall("TIT2")
    taggarna.save(v2_version=3, v23_sep=None)


def _tagga_flac(fil: Path) -> None:
    ljud = FLAC(fil)
    ljud["genre"] = ["Pop", "Disco"]
    ljud["title"] = "Natt"
    ljud[SERATO_I_VORBIS] = "abc"
    bild = Picture()
    bild.data = b"y" * 99
    ljud.add_picture(bild)
    ljud.save()


def _tagga_ogg(fil: Path) -> None:
    ljud = OggVorbis(fil)
    ljud["genre"] = ["Rock"]
    ljud["title"] = "Dag"
    ljud[SERATO_I_VORBIS] = "abc"
    ljud.save()


def _tagga_m4a(fil: Path) -> None:
    ljud = MP4(fil)
    ljud["\xa9gen"] = ["Pop"]
    ljud[SERATO_I_MP4] = [MP4FreeForm(b"cue\x00")]
    ljud.save()


def _utan_tagg(_fil: Path) -> None:
    """Tonerna har redan ingen tagg."""


TAGGNINGEN: dict[str, Callable[[Path], Any]] = {
    "v23.mp3": lambda fil: tagga_id3(fil, 3),
    "under/v24.mp3": lambda fil: tagga_id3(fil, 4),
    "utan_tagg.mp3": _utan_tagg,
    "a.aiff": lambda fil: tagga_id3(fil, 3),
    "w.wav": lambda fil: tagga_id3(fil, 3),
    "utan_tagg.wav": _utan_tagg,
    "f.flac": _tagga_flac,
    "m.m4a": _tagga_m4a,
    "o.ogg": _tagga_ogg,
}
LATARNA = tuple(TAGGNINGEN)
MED_ID3 = ("v23.mp3", "under/v24.mp3", "a.aiff", "w.wav")
MED_SERATO = (*MED_ID3, "f.flac", "m.m4a", "o.ogg")


def skapa_musiken(mapp: Path) -> None:
    for namn, tagga in TAGGNINGEN.items():
        tagga(skriv_ton(mapp / namn))


# --- Taggarna ------------------------------------------------------------------------------------


def _oppna(fil: Path) -> Any:
    """Filen som den är lagrad, utan att mutagen översätter ID3-taggen till v2.4."""
    klass = ID3_KLASSERNA.get(fil.suffix)
    return klass(fil, translate=False) if klass else mutagen.File(fil)


def _namnen(fil: Path) -> dict[str, str]:
    if fil.suffix in ID3_KLASSERNA:
        return ID3_NAMNEN
    return MP4_NAMNEN if fil.suffix == ".m4a" else VORBIS_NAMNEN


def vardet(fil: Path, falt: str) -> list[str]:
    """Fältets värden i filen: `genre`, `titel` eller `artist`."""
    varden = (_oppna(fil).tags or {}).get(_namnen(fil)[falt], [])
    return [str(varde) for varde in getattr(varden, "text", varden)]


def ovriga_falt(fil: Path, falt: str) -> dict[str, str]:
    """Alla andra fält i filen, med bilderna i FLAC."""
    ljud = _oppna(fil)
    falten = {namn: repr(varde) for namn, varde in dict(ljud.tags or {}).items()}
    falten.pop(_namnen(fil)[falt], None)
    return falten | {"bilderna": repr([bild.data for bild in getattr(ljud, "pictures", [])])}


def _signaturens_namn(fil: Path) -> str:
    if fil.suffix in ID3_KLASSERNA:
        return SIGNATUR_I_ID3
    return SIGNATUR_I_MP4 if fil.suffix == ".m4a" else SIGNATUR_I_VORBIS


def signaturen(fil: Path) -> list[str]:
    """Värdena i signaturens fält. Tom när fältet inte finns."""
    varden = (_oppna(fil).tags or {}).get(_signaturens_namn(fil), [])
    if fil.suffix == ".m4a":
        return [bytes(varde).decode() for varde in varden]
    return [str(varde) for varde in getattr(varden, "text", varden)]


def ovriga_utan_signaturen(fil: Path) -> dict[str, str]:
    """Alla fält utom genren och signaturen."""
    falten = ovriga_falt(fil, "genre")
    falten.pop(_signaturens_namn(fil), None)
    return falten


def id3_versionen(fil: Path) -> tuple[int, int, int]:
    return _oppna(fil).tags.version


def seratos_falt(fil: Path) -> bytes:
    """Cue points i Seratos fält."""
    taggarna = _oppna(fil).tags
    if fil.suffix in ID3_KLASSERNA:
        return taggarna[SERATO_I_ID3].data
    if fil.suffix == ".m4a":
        return bytes(taggarna[SERATO_I_MP4][0])
    return taggarna[SERATO_I_VORBIS][0].encode()


# --- Ljudet --------------------------------------------------------------------------------------


def _ljudet_i_mp3(data: bytes) -> bytes:
    """Allt efter ID3v2-taggen och före en ID3v1-tagg."""
    if data.startswith(b"ID3"):
        data = data[ID3(BytesIO(data)).size :]
    return data[:-128] if data[-128:-125] == b"TAG" else data


def _blocket(data: bytes, namn: bytes, ordning: str) -> bytes:
    """Innehållet i ett block i en AIFF- eller WAV-fil."""
    plats = 12
    while data[plats : plats + 4] != namn:
        langd = int.from_bytes(data[plats + 4 : plats + 8], ordning)
        plats += 8 + langd + langd % 2
    langd = int.from_bytes(data[plats + 4 : plats + 8], ordning)
    return data[plats + 8 : plats + 8 + langd]


def _ljudet_i_flac(data: bytes) -> bytes:
    """Allt efter det sista metadatablocket."""
    plats, sista = 4, False
    while not sista:
        sista = bool(data[plats] & 0x80)
        plats += 4 + int.from_bytes(data[plats + 1 : plats + 4])
    return data[plats:]


def _ljudet_i_m4a(data: bytes) -> bytes:
    """Ljudet från platsen som filens index pekar ut, så att ett fel index också märks."""
    indexet = data.index(b"stco") + 12
    borjan = int.from_bytes(data[indexet : indexet + 4])
    mdat = data.index(b"mdat") - 4
    return data[borjan : mdat + int.from_bytes(data[mdat : mdat + 4])]


def _ljudet_i_ogg(data: bytes) -> bytes:
    """Paketen efter Vorbis tre inledande paket."""
    strommen, sidorna = BytesIO(data), []
    while strommen.tell() < len(data):
        sidorna.append(OggPage(strommen))
    return b"".join(OggPage.to_packets(sidorna)[3:])


LJUDLASARNA: dict[str, Callable[[bytes], bytes]] = {
    ".mp3": _ljudet_i_mp3,
    ".aiff": lambda data: _blocket(data, b"SSND", "big"),
    ".wav": lambda data: _blocket(data, b"data", "little"),
    ".flac": _ljudet_i_flac,
    ".m4a": _ljudet_i_m4a,
    ".ogg": _ljudet_i_ogg,
}


def ljudet(fil: Path) -> bytes:
    """Ljudet i filen, utan taggar."""
    innehallet = LJUDLASARNA[fil.suffix](fil.read_bytes())
    assert innehallet, f"inget ljud i {fil.name}"
    return innehallet


# --- Skrivningar som misslyckas ------------------------------------------------------------------


def avbryt_skrivningarna(monkeypatch: pytest.MonkeyPatch, fil: Path, antal: int) -> None:
    """Avbryter så många skrivningar av filen strax före slutet. Den andra är återställningen.

    Filen blir skadad men går fortfarande att läsa och skriva.
    """
    riktiga, kvar = shutil.copyfileobj, [OSError("disken är full")] * antal

    def avbruten(inn: BinaryIO, ut: BinaryIO, *argument: Any) -> None:
        if not kvar or Path(ut.name) != fil:
            riktiga(inn, ut, *argument)
            return
        ut.write(inn.read()[:-10])
        ut.truncate()
        raise kvar.pop()

    monkeypatch.setattr(shutil, "copyfileobj", avbruten)


def raddade_kopior(hemmet: Path) -> list[bytes]:
    """Innehållet i varje fil i mappen raddade."""
    return [fil.read_bytes() for fil in (hemmet / RADDADE).rglob("*") if fil.is_file()]
