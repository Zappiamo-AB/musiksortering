# SPDX-License-Identifier: GPL-2.0-or-later
"""Gissar DJ-taggen för en låt ur de sorterade låtarna och de genrebyten som redan är gjorda.

Används av genreredigerare.py. Rör inga ljudfiler.
"""

from __future__ import annotations

import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Protocol

UTAN_GENRE = "(ingen genretagg)"
ANTAL_FORSLAG = 3
ARTISTSKILJARE = re.compile(r"\s*(?:,|&|\+|/|;| feat\.? | ft\.? | vs\.? | x )\s*", re.IGNORECASE)
GASTEN = re.compile(r"(?:feat\.?|ft\.?|featuring) ([^()\[\]]+)", re.IGNORECASE)
REMIXAREN = re.compile(
    r"[(\[]([^()\[\]]+?) (?:remix|mix|edit|bootleg|mashup|rework)", re.IGNORECASE
)
INTE_ARTIST = {"original", "extended", "radio", "club"}
VERSIONEN = re.compile(
    r"remix|original mix|extended|radio edit|club mix|mashup|bootleg| vs|feat|remaster"
)
Drag = tuple[str, str | int]


class Lat(Protocol):
    """Det som gissningen behöver veta om en låt."""

    fil: Path
    fel: str
    langd: float
    bpm: str
    ar: str

    @property
    def genretext(self) -> str: ...
    @property
    def titel(self) -> str: ...
    @property
    def artister(self) -> list[str]: ...


def forsta_genren(varden: list[str]) -> str:
    """Genren som låten räknas till: det första värdet som inte är tomt, som i tjänsten."""
    return next((varde.strip() for varde in varden if varde.strip()), UTAN_GENRE)


def artisterna(lat: Lat) -> set[str]:
    """Artisterna, gästerna och remixarna."""
    delar = [*lat.artister, *GASTEN.findall(lat.titel), *REMIXAREN.findall(lat.titel)]
    namn = {n.strip().lower() for delen in delar for n in ARTISTSKILJARE.split(delen)}
    return {n for n in namn if len(n) > 1} - INTE_ARTIST


def dragen(lat: Lat) -> set[Drag]:
    """Det som gissningen bygger på: artister, längd, version i titeln, tempo och årtal."""
    drag: set[Drag] = {("artist", namn) for namn in artisterna(lat)}
    drag |= {("version", ordet) for ordet in VERSIONEN.findall(lat.titel.lower())}
    drag.add(("langd", min(int(lat.langd // 45), 11)))
    if tempo := re.match(r"\d+", lat.bpm):
        drag.add(("bpm", int(tempo[0]) // 6))
    if aret := re.match(r"\d{4}", lat.ar):
        drag.add(("ar", int(aret[0]) // 5))
    return drag


def tidigare_byten(loggen: Path) -> dict[str, Counter[str]]:
    """Genrebytena i loggen: vilken genre en låt med en viss genre har fått."""
    byten: dict[str, Counter[str]] = defaultdict(Counter)
    if not loggen.exists():
        return byten
    for raden in loggen.read_text(encoding="utf8").splitlines():
        try:
            rad = json.loads(raden)
            if rad.get("falt", "genre") == "genre":  # de äldsta raderna saknar fältets namn
                byten[forsta_genren(rad["fore"])][forsta_genren(rad["efter"])] += 1
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return byten


class Gissare:
    """Gissar genren ur de sorterade låtarna (naiv Bayes) och de tidigare bytena."""

    def __init__(
        self,
        latar: list[Lat],
        byten: dict[str, Counter[str]],
        kallan: str = "",
        sorterat_ar_last: bool = True,
    ) -> None:
        self.kallan, self.sorterat_ar_last = kallan, sorterat_ar_last
        self.facit = {lat.fil: lat for lat in latar if not lat.fel and lat.genretext != UTAN_GENRE}
        self.genrer = Counter(lat.genretext for lat in self.facit.values())
        self.byten = byten
        self.per_drag: dict[Drag, Counter[str]] = defaultdict(Counter)
        for lat in self.facit.values():
            for drag in dragen(lat):
                self.per_drag[drag][lat.genretext] += 1

    def sannolikheter(self, lat: Lat) -> dict[str, float]:
        """Sannolikheten per genre. En låt som redan är sorterad räknas inte som sitt eget facit."""
        egen = Counter([lat.genretext]) if lat.fil in self.facit else Counter()
        genrer = self.genrer - egen
        alla = genrer.total()
        poang = {genre: math.log(antal / alla) for genre, antal in genrer.items()}
        for drag in dragen(lat):
            traffar = self.per_drag.get(drag, Counter()) - egen
            if traffar:
                vikt = 0.1 if drag[0] == "artist" else 2.5
                for genre, antal in genrer.items():
                    andel = (traffar[genre] + vikt * antal / alla) / (antal + vikt)
                    poang[genre] += math.log(andel)
        for genre, faktor in self.fran_loggen(lat.genretext, genrer).items():
            poang[genre] += math.log(faktor)
        hogst = max(poang.values(), default=0)
        tal = {genre: math.exp(p - hogst) for genre, p in poang.items()}
        summan = sum(tal.values())
        return {genre: t / summan for genre, t in tal.items()}

    def fran_loggen(self, genren: str, genrer: Counter[str]) -> dict[str, float]:
        """Hur mycket troligare varje genre blir av bytena från låtens nuvarande genre."""
        byten = self.byten.get(genren, Counter())
        return {genre: 1 + 5 * byten[genre] for genre in genrer}

    def forslag(self, latar: list[Lat]) -> list[str]:
        """De troligaste genrerna för låtarna tillsammans. Tomt om de redan finns i Sorterat."""
        okanda = [lat for lat in latar if lat.genretext not in self.genrer]
        summan: Counter[str] = Counter()
        for lat in okanda:
            summan.update(self.sannolikheter(lat))
        return [genre for genre, _ in summan.most_common(ANTAL_FORSLAG)]
