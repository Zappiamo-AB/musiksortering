# SPDX-License-Identifier: GPL-2.0-or-later
"""Låtarna i mapparna: vilka de är, vad de har för värden och var de får flyttas."""

from __future__ import annotations

import re
from collections.abc import Collection
from dataclasses import dataclass, field
from pathlib import Path

from genregissning import forsta_genren
from genretaggar import (
    ARTIST,
    GENRE,
    SIGNATUR,
    TITEL,
    Falt,
    Taggfel,
    forsta_vardet,
    las_falt,
    oppna,
)
from nya_genrer import signaturen

ANDELSER = {".mp3", ".flac", ".m4a", ".aif", ".aiff", ".wav", ".ogg"}
OSORTERAT = "Osorterat"
SORTERAT = "Sorterat"
SORTERAT_I_DRIVE = "Library/CloudStorage/GoogleDrive-*/*/Musiksortering/Sorterat"
FLYTTBARA = ("Manuell hantering", "Dubbletter")


def malet_i_osorterat(fil: Path) -> Path:
    """Platsen i Osorterat för en fil i Manuell hantering eller Dubbletter. Aldrig från Sorterat."""
    for mapp in fil.parents:
        osorterat = mapp.parent / OSORTERAT
        if mapp.name in FLYTTBARA and osorterat.is_dir():
            return osorterat / fil.name
    raise Taggfel(f"bara filer i {' och '.join(FLYTTBARA)} kan flyttas till {OSORTERAT}")


def flytta(fran: Path, till: Path) -> None:
    """Flyttar filen utan att skriva över. Samma volym, så Google Drive ser en flytt."""
    if not fran.exists():
        raise Taggfel("filen finns inte kvar, den kan ha sorterats eller flyttats")
    if till.exists():
        raise Taggfel(f"det finns redan en fil med samma namn i {till.parent.name}")
    fran.rename(till)


@dataclass
class Lat:
    fil: Path
    varden: dict[Falt, list[str]] = field(default_factory=dict)
    fel: str = ""
    langd: float = 0
    bpm: str = ""
    ar: str = ""

    def text(self, falt: Falt) -> str:
        return ", ".join(self.varden.get(falt, []))

    @property
    def titel(self) -> str:
        return self.text(TITEL)

    @property
    def artister(self) -> list[str]:
        return self.varden.get(ARTIST, [])

    @property
    def genretext(self) -> str:
        return forsta_genren(self.varden.get(GENRE, []))

    @property
    def ar_signerad(self) -> bool:
        """Om signaturen gäller låtens genre, så att tjänsten skapar den."""
        return signaturen(self.genretext) in self.varden.get(SIGNATUR, [])


BPM = ("TBPM", "tmpo", "bpm")
AR = ("TDRC", "TYER", "\xa9day", "date")


def las_lat(fil: Path) -> Lat:
    try:
        ljud = oppna(fil)
        varden = {falt: las_falt(ljud, falt) for falt in (GENRE, TITEL, ARTIST, SIGNATUR)}
        return Lat(
            fil,
            varden,
            langd=ljud.info.length,
            bpm=forsta_vardet(ljud, BPM),
            ar=forsta_vardet(ljud, AR),
        )
    except Exception as fel:  # noqa: BLE001 - en trasig fil ska inte stoppa listan
        return Lat(fil, fel=str(fel) or type(fel).__name__)


def att_skapa(latar: list[Lat], genrer: Collection[str]) -> list[Lat]:
    """Låtarna vars genre inte finns i Sorterat och inte är signerad (FR-016c)."""
    return [lat for lat in latar if lat.genretext not in genrer and not lat.ar_signerad]


def saknade(lat: Lat) -> list[str]:
    """Fälten som är tomma, så att filen skulle hamna i Manuell hantering igen."""
    return [f.namn for f in (GENRE, TITEL, ARTIST) if not "".join(lat.varden.get(f, [])).strip()]


def forslag(lat: Lat, falt: Falt) -> str:
    """Texten som rutan börjar med. En titel som saknas föreslås ur filnamnet, utan spårnummer."""
    varden = lat.varden.get(falt, [])
    if falt == TITEL and not "".join(varden).strip():
        return re.sub(r"^\d{1,2}(-\d{1,2})?[ ._-]+(?=\S)", "", lat.fil.stem)
    return "; ".join(varden)


def tolka(lat: Lat, falt: Falt, text: str) -> list[str]:
    """Texten delas på `;` bara när fältet redan har flera värden, till exempel flera artister."""
    if len(lat.varden.get(falt, [])) < 2:
        return [text.strip()]
    return [delen.strip() for delen in text.split(";") if delen.strip()]


def hitta(mappen: Path) -> list[Path]:
    return sorted(
        fil
        for fil in mappen.rglob("*")
        if fil.suffix.lower() in ANDELSER
        and not fil.name.startswith(".")
        and fil.is_file()
        and not fil.is_symlink()
    )


def hitta_sorterat(mappen: Path) -> Path | None:
    """Sorterat i samma enhet som mappen, annars i Musiksortering i Google Drive för datorn."""
    for niva in (mappen, *mappen.parents):
        if niva.name == SORTERAT:
            return niva
        if niva.name in (OSORTERAT, *FLYTTBARA) and (niva.parent / SORTERAT).is_dir():
            return niva.parent / SORTERAT
        if (niva / SORTERAT).is_dir() and (niva / OSORTERAT).is_dir():
            return niva / SORTERAT
    return next((m for m in sorted(Path.home().glob(SORTERAT_I_DRIVE)) if m.is_dir()), None)
