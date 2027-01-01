# SPDX-License-Identifier: GPL-2.0-or-later
"""Arbetet på filerna: ändringarna och flyttarna som görs, och ångras, tillsammans.

Ett fel i en fil stoppar inte de andra. Varje ändring loggas.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

from genrelatar import Lat, flytta
from genretaggar import GENRE, SIGNATUR, Aterstallningsfel, Varden, andra_falten

Andring = tuple[Lat, Varden]  # låten och de nya värdena
Flytt = tuple[Lat, Path]  # låten och den nya platsen
Fel = tuple[str, Exception]


def behover_skrivas(lat: Lat, nya: Varden) -> bool:
    """En fil som kan vara skadad skrivs inte, inte heller av ett ångra.

    Samma genre skrivs om: då försvinner ett extra genrefält (gnre) i M4A, som tjänsten läser, och
    en låt som redan har taggen kan signeras.
    """
    if lat.fel:
        return False
    return GENRE in nya or any(lat.varden[falt] != varden for falt, varden in nya.items())


@dataclass
class Arbete:
    """Ändringar och flyttar som hör ihop, så att ett enda ångra tar tillbaka båda."""

    andringar: list[Andring] = field(default_factory=list)
    flyttar: list[Flytt] = field(default_factory=list)

    def __bool__(self) -> bool:
        return bool(self.andringar or self.flyttar)


class Utforande:
    """Gör eller ångrar ett arbete, och minns vad som är kvar och vad som ångrar det gjorda."""

    def __init__(self, arbete: Arbete, loggen: Path, visa: Callable[[str], object]) -> None:
        self.kvar = Arbete(list(arbete.andringar), list(arbete.flyttar))
        self.gjort = Arbete()
        self.felen: list[Fel] = []
        self.loggen, self.visa = loggen, visa

    def gor(self) -> None:
        """Skriver före flytten, så att tjänsten aldrig läser en låt i Osorterat utan signaturen.

        En låt som inte gick att skriva flyttas inte.
        """
        self._skriv_alla(self.kvar.andringar)
        oskrivna = {lat.fil for lat, _ in self.kvar.andringar}
        self._flytta_alla([flytt for flytt in self.kvar.flyttar if flytt[0].fil not in oskrivna])

    def angra(self) -> None:
        """Flyttar tillbaka före skrivningen. En låt som inte gick att flytta skrivs inte."""
        self._flytta_alla(self.kvar.flyttar)
        oflyttade = {lat.fil for lat, _ in self.kvar.flyttar}
        self._skriv_alla([a for a in self.kvar.andringar if a[0].fil not in oflyttade])

    def _skriv_alla(self, andringar: list[Andring]) -> None:
        for nummer, andringen in enumerate(list(andringar), 1):
            self.visa(f"Skriver {nummer} av {len(andringar)} …")
            if behover_skrivas(*andringen):
                self._skriv(andringen)
            else:
                self.kvar.andringar.remove(andringen)

    def _skriv(self, andringen: Andring) -> None:
        lat, nya = andringen
        try:
            fore = andra_falten(lat.fil, nya)
            self.kvar.andringar.remove(andringen)
            self.gjort.andringar.append((lat, fore))
            lat.varden.update(nya)
            self._logga_andringen(lat.fil, fore, nya)
        except Exception as fel:  # noqa: BLE001 - en trasig fil ska inte stoppa de andra
            self.felen.append((lat.fil.name, fel))
            if isinstance(fel, Aterstallningsfel):
                lat.fel = "kan vara skadad, den orörda låten finns i mappen raddade"

    def _flytta_alla(self, flyttar: list[Flytt]) -> None:
        for flytten in list(flyttar):
            self._flytta(flytten)

    def _flytta(self, flytten: Flytt) -> None:
        lat, till = flytten
        fran = lat.fil
        try:
            flytta(fran, till)
            self.kvar.flyttar.remove(flytten)
            self.gjort.flyttar.append((lat, fran))
            lat.fil = till
            self._logga(till, "mapp", [str(fran.parent)], [str(till.parent)])
        except Exception as fel:  # noqa: BLE001 - ett fel ska inte stoppa de andra filerna
            self.felen.append((fran.name, fel))

    def _logga_andringen(self, fil: Path, fore: Varden, efter: Varden) -> None:
        """En rad per fält. Signaturen loggas inte."""
        for falt in efter:
            if falt != SIGNATUR:
                self._logga(fil, falt.namn, fore[falt], efter[falt])

    def _logga(self, fil: Path, falt: str, fore: list[str], efter: list[str]) -> None:
        self.loggen.parent.mkdir(parents=True, exist_ok=True)
        rad = {
            "tid": datetime.now().astimezone().isoformat(timespec="seconds"),
            "fil": str(fil),
            "falt": falt,
            "fore": fore,
            "efter": efter,
        }
        with self.loggen.open("a", encoding="utf8") as ut:
            ut.write(json.dumps(rad, ensure_ascii=False) + "\n")
