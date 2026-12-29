"""Vilka filer som `.dockerignore` utesluter ur bygget, utan docker.

Reglerna är Dockers: en rad i taget, den sista raden som träffar avgör, `!` tar med igen, och en
rad som träffar en katalog gäller allt i den. `*` och `?` går inte över `/`, och `**` gör det.
Teckenklasser (`[…]`) och `\\` stöds inte här och ger ett fel, så att provet aldrig gissar.
"""

from __future__ import annotations

import re
from pathlib import PurePosixPath

JOKRARNA = {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]"}
DELARNA = re.compile(r"\*\*/|\*\*|\*|\?|[^*?]+")


def _uttrycket(monstret: str) -> re.Pattern[str]:
    if re.search(r"[\[\\]", monstret):
        raise ValueError(f"mönstret stöds inte i provet: {monstret}")
    delarna = DELARNA.findall(monstret.strip("/"))
    return re.compile("".join(JOKRARNA.get(delen, re.escape(delen)) for delen in delarna))


def _raderna(texten: str) -> list[str]:
    raderna = [raden.strip() for raden in texten.splitlines()]
    return [raden for raden in raderna if raden and not raden.startswith("#")]


def _traffar(raden: str, filen: str) -> bool:
    """Raden träffar filen eller någon av katalogerna den ligger i."""
    uttrycket = _uttrycket(raden.removeprefix("!").strip())
    sokvagen = PurePosixPath(filen)
    return any(uttrycket.fullmatch(str(del_)) for del_ in (sokvagen, *sokvagen.parents))


def utesluts(texten: str, filen: str) -> bool:
    """Om filen, med sökvägen från repots rot, utesluts av innehållet i `.dockerignore`."""
    avgor = [raden for raden in _raderna(texten) if _traffar(raden, filen)]
    return bool(avgor) and not avgor[-1].startswith("!")
