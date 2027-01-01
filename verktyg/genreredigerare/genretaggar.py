# SPDX-License-Identifier: GPL-2.0-or-later
"""Läser och ändrar fält i en ljudfil utan att röra ljudet eller de andra taggarna.

Ändringen görs först i en kopia, som kontrolleras (rätt värden, alla andra taggar lika, samma
längd) innan originalet skrivs. Det skyddar bland annat cue points. Går originalet varken att
skriva eller återställa finns en orörd kopia i ~/.local/state/genreredigerare/raddade/.
"""

from __future__ import annotations

import os
import re
import shutil
import tempfile
from collections import Counter
from collections.abc import Collection, Iterator
from contextlib import contextmanager, suppress
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import mutagen
from mutagen.aiff import AIFF
from mutagen.id3 import ID3, TCON, TIT2, TPE1, TXXX, TextFrame
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4
from mutagen.wave import WAVE

MED_ID3 = {".mp3": MP3, ".aif": AIFF, ".aiff": AIFF, ".wav": WAVE}
# Loggens och de räddade kopiornas mapp i hemkatalogen.
TILLSTANDET = ".local/state/genreredigerare"
# Början på namnet för ett eget fält i M4A. Det har byte som värden.
EGET_I_MP4 = "----:"


class Taggfel(Exception):
    """Filen går inte att läsa eller ändra säkert."""


class Aterstallningsfel(Taggfel):
    """Filen kan vara skadad. Felet säger var den orörda kopian finns."""


@dataclass(frozen=True)
class Falt:
    """Ett fält som går att ändra, med namnet i varje taggformat.

    Ett eget fält har en beskrivning, som är dess namn i ID3.
    """

    namn: str
    ram: type[TextFrame]
    mp4: str
    vorbis: str
    beskrivning: str = ""

    def nyckel(self, ljud) -> str:
        if isinstance(ljud.tags, ID3):
            delarna = (self.ram.__name__, self.beskrivning)
            return ":".join(filter(None, delarna))
        return self.mp4 if isinstance(ljud, MP4) else self.vorbis

    def id3_ramen(self, kodning: int, varden: list[str]) -> TextFrame:
        egna = {"desc": self.beskrivning} if self.beskrivning else {}
        return self.ram(encoding=kodning, text=varden, **egna)


GENRE = Falt("genre", TCON, "\xa9gen", "genre")
TITEL = Falt("titel", TIT2, "\xa9nam", "title")
ARTIST = Falt("artist", TPE1, "\xa9ART", "artist")
# Signaturen av en ny genre, som tjänsten läser (R26 punkt 2 i specs/002-sortering).
SIGNATUR = Falt(
    "signatur",
    TXXX,
    f"{EGET_I_MP4}se.zappiamo:MUSIKSORTERING_GENRE",
    "MUSIKSORTERING_GENRE",
    "MUSIKSORTERING_GENRE",
)
Varden = dict[Falt, list[str]]


def _oppna_med_id3(fil: Path, klass):
    """En fil med ID3v2.3 behåller sin version."""
    ljud = klass(fil)
    if ljud.tags is not None and ljud.tags.version < (2, 4, 0):
        return klass(fil, v2_version=3)
    return ljud


def oppna(fil: Path):
    """Öppnar filen utan att byta ID3-version."""
    klass = MED_ID3.get(fil.suffix.lower())
    ljud = _oppna_med_id3(fil, klass) if klass else mutagen.File(fil)
    if ljud is None:
        raise Taggfel("okänt ljudformat")
    return ljud


def _texten(varde) -> str:
    """Byte som inte är UTF-8 bevaras, så att ett ångra skriver tillbaka samma värde."""
    return varde.decode("utf8", "surrogateescape") if isinstance(varde, bytes) else str(varde)


def _texterna(varden) -> list[str]:
    """Värdena i ett fält som text, oavsett taggformat."""
    return [_texten(varde) for varde in getattr(varden, "text", varden)]


def las_falt(ljud, falt: Falt) -> list[str]:
    if ljud.tags is None:
        return []
    return _texterna(ljud.tags.get(falt.nyckel(ljud), []))


KODNINGEN = re.compile(r"encoding=<Encoding\.\w+: \d+>, ")


def ar_tomt(ram) -> bool:
    """Ett textfält utan text, som försvinner när taggen skrivs.

    TXXX har ett eget namn och räknas inte som tomt.
    """
    return isinstance(ram, TextFrame) and not isinstance(ram, TXXX) and not any(map(str, ram.text))


def _ovriga_i_id3(taggar: ID3, undantagna: set[str]) -> list[tuple[str, str]]:
    falten = [
        (namn, KODNINGEN.sub("", repr(ram)))
        for namn, ram in taggar.items()
        if namn not in undantagna and not ar_tomt(ram)
    ]
    langd = 3 if taggar.version < (2, 3, 0) else 4
    return falten + [(r[:langd].decode("latin-1"), repr(r)) for r in taggar.unknown_frames]


def _ovriga_utan_id3(ljud, undantagna: set[str]) -> list[tuple[str, str]]:
    """Fälten i M4A, FLAC och Ogg. FLAC har bilderna utanför taggarna."""
    sma = {namn.lower() for namn in undantagna}
    falten = [(n, repr(v)) for n, v in dict(ljud.tags).items() if n.lower() not in sma]
    return falten + [("bild", repr(bild.data)) for bild in getattr(ljud, "pictures", [])]


def ovriga_taggar(ljud, falten: Collection[Falt]) -> Counter[tuple[str, str]]:
    """Alla fält utom `falten`, med namn och värde. Också cue points (GEOB i ID3) och bilder.

    Textens kodning räknas inte: ID3v2.3 med UTF-8 skrivs om till UTF-16 med samma text. Tomma
    textfält räknas inte heller.
    """
    if ljud.tags is None:
        return Counter()
    undantagna = {falt.nyckel(ljud) for falt in falten}
    if isinstance(ljud.tags, ID3):
        return Counter(_ovriga_i_id3(ljud.tags, undantagna))
    return Counter(_ovriga_utan_id3(ljud, undantagna))


def _spara_id3(ljud, nya: Varden) -> None:
    """Sparar med samma ID3-version som filen har. v2.3 har inte UTF-8, så där blir det UTF-16."""
    version, kodning = (3, 1) if ljud.tags.version < (2, 4, 0) else (4, 3)
    for falt, varden in nya.items():
        ljud.tags.delall(falt.nyckel(ljud))
        if varden:
            ljud.tags.add(falt.id3_ramen(kodning, varden))
    ljud.save(v2_version=version, v23_sep=None)


def _satt_utan_id3(taggar, nyckel: str, varden: list[str]) -> None:
    if nyckel.startswith(EGET_I_MP4):
        varden = [varde.encode("utf8", "surrogateescape") for varde in varden]
    if varden:
        taggar[nyckel] = varden
    elif nyckel in taggar:
        del taggar[nyckel]


def _spara_utan_id3(ljud, nya: Varden) -> None:
    for falt, varden in nya.items():
        _satt_utan_id3(ljud.tags, falt.nyckel(ljud), varden)
    ljud.save()


def satt_falten(fil: Path, nya: Varden) -> None:
    ljud = oppna(fil)
    if ljud.tags is None:
        ljud.add_tags()
    spara = _spara_id3 if isinstance(ljud.tags, ID3) else _spara_utan_id3
    spara(ljud, nya)


def _skriv_over(original: Path, kalla: Path) -> None:
    """Skriver innehållet i samma fil, så att Google Drive ser en ändring och inte en ny fil."""
    with kalla.open("rb") as inn, original.open("r+b") as ut:
        shutil.copyfileobj(inn, ut, 1024 * 1024)
        ut.truncate()
        ut.flush()
        os.fsync(ut.fileno())


def _kontrollera_vardena(efter, nya: Varden) -> None:
    for falt, varden in nya.items():
        if las_falt(efter, falt) != varden:
            raise Taggfel(f"fältet {falt.namn} blev inte rätt i kopian, filen är orörd")


def _kontrollera_kopian(fore, efter, nya: Varden) -> None:
    """Stoppar ändringen om kopian skiljer sig från originalet i något annat än fälten."""
    _kontrollera_vardena(efter, nya)
    taggar_fore, taggar_efter = ovriga_taggar(fore, nya), ovriga_taggar(efter, nya)
    if taggar_fore != taggar_efter:
        skillnaden = (taggar_fore - taggar_efter) + (taggar_efter - taggar_fore)
        falten = ", ".join(sorted({namn for namn, _ in skillnaden}))
        raise Taggfel(f"andra taggar skulle ha ändrats ({falten}), filen är orörd")
    if abs(fore.info.length - efter.info.length) > 0.01:
        raise Taggfel("ljudets längd skulle ha ändrats, filen är orörd")


def _kontrollera_att_filen_ar_oandrad(fil: Path, fore: os.stat_result) -> None:
    """Stoppar ändringen om något annat har skrivit i filen sedan den kopierades."""
    nu = fil.stat()
    if (nu.st_size, nu.st_mtime_ns) != (fore.st_size, fore.st_mtime_ns):
        raise Taggfel("filen ändrades av något annat under tiden, den är orörd")


def _ersatt(fil: Path, kopia: Path, orord: Path) -> None:
    """Skriver den kontrollerade kopian i filen, och det gamla innehållet igen om det avbryts."""
    # En fil som inte går att skriva i stoppar ändringen här, innan något är skrivet.
    fil.open("r+b").close()
    try:
        _skriv_over(fil, kopia)
    except BaseException as felet:
        _aterstall(fil, orord, felet)
        raise


def _aterstall(fil: Path, orord: Path, felet: BaseException) -> None:
    try:
        _skriv_over(fil, orord)
    except BaseException as nytt_fel:
        raise Aterstallningsfel(
            f"skrivningen avbröts ({felet}) och filen gick inte att återställa ({nytt_fel}). "
            f"Den orörda låten finns i {orord}"
        ) from nytt_fel


def _raddade() -> Path:
    """Mappen för de orörda kopiorna. Den är fast, eftersom macOS städar de tillfälliga."""
    return Path.home() / TILLSTANDET / "raddade"


def _stada(katalogen: Path) -> None:
    """Tar bort den orörda kopian, och mappen för dem när den är tom."""
    shutil.rmtree(katalogen, ignore_errors=True)
    with suppress(OSError):  # en tidigare räddad kopia ligger kvar
        katalogen.parent.rmdir()


@contextmanager
def _orord_kopia(fil: Path) -> Iterator[Path]:
    """En kopia av filen, som bara blir kvar om filen inte går att återställa.

    Kopian ligger från början där den ska finnas kvar, så att inget behöver skrivas när disken redan
    krånglar. Den får en egen katalog, så att den behåller sitt namn och aldrig skriver över en
    tidigare.
    """
    _raddade().mkdir(parents=True, exist_ok=True)
    katalogen = Path(tempfile.mkdtemp(prefix=f"{datetime.now():%Y-%m-%d}-", dir=_raddade()))
    try:
        orord = katalogen / fil.name
        shutil.copyfile(fil, orord)
        yield orord
    except Aterstallningsfel:
        raise
    except BaseException:
        _stada(katalogen)
        raise
    _stada(katalogen)


def andra_falten(fil: Path, nya: Varden) -> Varden:
    """Ändrar fälten via en enda kontrollerad kopia. Ger värdena som filen hade före."""
    fore_stat = fil.stat()
    with _orord_kopia(fil) as orord, tempfile.TemporaryDirectory(prefix="genre-") as katalog:
        kopia = Path(katalog) / f"kopia{fil.suffix}"
        shutil.copyfile(orord, kopia)
        fore = oppna(orord)
        fore_varden = {falt: las_falt(fore, falt) for falt in nya}
        satt_falten(kopia, nya)
        _kontrollera_kopian(fore, oppna(kopia), nya)
        _kontrollera_att_filen_ar_oandrad(fil, fore_stat)
        _ersatt(fil, kopia, orord)
    return fore_varden


def andra(fil: Path, falt: Falt, varden: list[str]) -> list[str]:
    """Ändrar ett enda fält. Ger värdena som filen hade före."""
    return andra_falten(fil, {falt: varden})[falt]


def _lasbart(ljud, nyckel: str):
    """Fältet, eller inget när formatet inte godtar namnet. Vorbis godtar inte alla tecken."""
    try:
        return ljud.tags.get(nyckel)
    except (KeyError, ValueError):
        return None


def forsta_vardet(ljud, nycklar: tuple[str, ...]) -> str:
    """Det första värdet bland fälten, som bara läses för gissningen."""
    if ljud.tags is None:
        return ""
    falten = (_lasbart(ljud, nyckel) for nyckel in nycklar)
    return next((_texterna(varden)[0] for varden in falten if varden), "")
