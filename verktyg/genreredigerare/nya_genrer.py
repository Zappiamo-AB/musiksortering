# SPDX-License-Identifier: GPL-2.0-or-later
"""Nya genrer: signaturen av en genretagg, och genren som tjänsten skapar ur den.

Tjänsten har sin egen kod för samma regler (R26 punkt 1, 4 och 10 i specs/002-sortering). Båda
provas mot tests/facit/nya-genrer.json.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata

from genretaggar import GENRE, SIGNATUR, Varden

# Blanktecknen i JavaScript, som tjänsten räknar med. Pythons egna är inte exakt desamma.
BLANKTECKEN = "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
YTTRE_BLANKSTEG = re.compile(rf"\A[{BLANKTECKEN}]+|[{BLANKTECKEN}]+\Z")
BLANKSTEG = re.compile(rf"[{BLANKTECKEN}]+")
SIFFROR_OCH_TEXT = re.compile(r"[0-9]+ (?P<yttre>[^ ]+)(?: (?P<inre>.+))?", re.DOTALL)
OTILLATNA_TECKEN = re.compile(r'[\\/<>:"?*|\x00-\x1f\x7f-\x9f]')
OTHER = "5 other"


def _utan_yttre_blanksteg(text: str) -> str:
    return YTTRE_BLANKSTEG.sub("", text)


def _med_enkla_blanksteg(text: str) -> str:
    """Texten som taggar jämförs med: i NFC, med gemener och flera blanksteg i rad som ett."""
    normaliserad = unicodedata.normalize("NFC", _utan_yttre_blanksteg(text)).lower()
    return BLANKSTEG.sub(" ", normaliserad)


def signaturen(genretagg: str) -> str:
    """Kontrollsumman av taggen som den står. Skiftläget och blankstegen inuti räknas."""
    taggen = unicodedata.normalize("NFC", _utan_yttre_blanksteg(genretagg))
    return "v1:" + hashlib.sha256(f"musiksortering-genre:{taggen}".encode()).hexdigest()


def ar_other(genretagg: str) -> bool:
    """`5 OTHER` skapar aldrig en genre (FR-016a)."""
    return _med_enkla_blanksteg(genretagg) == OTHER


def _mappnamnet(text: str) -> str:
    """Mappens namn med stor första bokstav (FR-008). Tjänsten kortar också namn över 255 byte."""
    med_stor_bokstav = unicodedata.normalize("NFC", text[:1].upper() + text[1:])
    namnet = _utan_yttre_blanksteg(OTILLATNA_TECKEN.sub("_", med_stor_bokstav))
    return re.sub(r"\A[.-]|\.\Z", "_", namnet)


def genren_ur_taggen(genretagg: str) -> str | None:
    """Genren för en tagg med siffror, blanksteg och text, annars None.

    Det första ordet är den yttre mappen och resten är undermappen.
    """
    delarna = SIFFROR_OCH_TEXT.fullmatch(_med_enkla_blanksteg(genretagg))
    if delarna is None:
        return None
    return "/".join(_mappnamnet(delen) for delen in delarna.groups() if delen)


def genren_att_skapa(genretagg: str) -> str | None:
    """Genren som taggen skapar, eller None när den inte kan bli en genre."""
    return None if ar_other(genretagg) else genren_ur_taggen(genretagg)


def signeringen(genretagg: str, genrerna: list[str]) -> Varden:
    """Fälten som skapar genren: alla låtens genrer och signaturen för den som gäller."""
    return {GENRE: genrerna, SIGNATUR: [signaturen(genretagg)]}
