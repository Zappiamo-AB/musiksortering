# SPDX-License-Identifier: GPL-2.0-or-later
"""Kör genreredigeraren i provet: tangenterna som användaren trycker på och det som syns."""

import asyncio
import functools
from collections.abc import AsyncIterator, Callable, Coroutine
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from genreredigerare import Genreredigerare
from textual.notifications import Notification
from textual.pilot import Pilot
from textual.widgets import DataTable, Input, OptionList, Static

GENRE, TITEL, ARTIST, FIL = 1, 2, 3, 4


def i_appen(prov: Callable[..., Coroutine[Any, Any, None]]) -> Callable[..., None]:
    """Gör ett asynkront prov till ett vanligt, så att pytest inte behöver ett tillägg."""

    @functools.wraps(prov)
    def kor(*argument: Any, **namngivna: Any) -> None:
        asyncio.run(prov(*argument, **namngivna))

    return kor


class Anvandaren:
    """Trycker på tangenter och läser skärmen."""

    def __init__(self, app: Genreredigerare, pilot: Pilot[None]) -> None:
        self.app, self.pilot = app, pilot

    async def lugn(self) -> None:
        """Väntar tills läsningen och skrivningen är klara och skärmen är ritad."""
        await self.pilot.pause()
        await self.app.workers.wait_for_complete()
        await self.pilot.pause()

    async def tills(self, klart: Callable[[], Any]) -> None:
        """Väntar på något som syns medan en läsning fortfarande pågår."""
        for _ in range(200):
            await self.pilot.pause(0.05)
            if klart():
                return
        raise AssertionError("skärmen ändrades inte inom tio sekunder")

    async def tryck(self, *tangenter: str) -> None:
        await self.pilot.press(*tangenter)
        await self.lugn()

    async def skriv(self, text: str) -> None:
        """Byter texten i den öppna rutan för titel eller artist och sparar."""
        self.app.screen.query_one("#text", Input).value = text
        await self.tryck("enter")

    async def sok(self, text: str) -> None:
        self.app.query_one("#sok", Input).value = text
        await self.lugn()
        self.app.query_one(DataTable).focus()
        await self.lugn()

    async def byt_genre(self, text: str) -> None:
        """Öppnar genrevalet, söker och väljer den översta raden."""
        await self.tryck("g")
        self.app.screen.query_one("#nytt", Input).value = text
        await self.lugn()
        await self.tryck("enter")

    def bekraftelsen_ar_oppen(self) -> bool:
        """Rutan efter genrevalet, som visas för en ny genre."""
        return self.rutan_ar_oppen() and not self.app.screen.query("#nytt")

    def bekraftelsens_text(self) -> str:
        """All text i bekräftelsen, med ett blanksteg mellan orden."""
        assert self.bekraftelsen_ar_oppen(), "bekräftelsen av en ny genre visas inte"
        texterna = [str(rutan.content) for rutan in self.app.screen.query(Static)]
        return " ".join(" ".join(texterna).split())

    def rutans_rader(self) -> list[str]:
        """Raderna i den öppna rutan som de står, utan de tomma."""
        assert self.rutan_ar_oppen(), "ingen ruta visas"
        texterna = [str(rutan.content) for rutan in self.app.screen.query(Static)]
        return [rad for rad in "\n".join(texterna).splitlines() if rad.strip()]

    async def ny_genre(self, text: str) -> None:
        """Väljer en genre som inte finns i Sorterat och bekräftar den."""
        await self.byt_genre(text)
        assert self.bekraftelsen_ar_oppen(), "bekräftelsen av en ny genre visas inte"
        await self.tryck("enter")

    def texten_i_valet(self) -> str:
        """Texten i det öppna genrevalets sökfält."""
        return self.app.screen.query_one("#nytt", Input).value

    async def klicka_i_valet(self, nummer: int) -> None:
        """Klickar på en rad i det öppna genrevalet. Den översta raden är nummer 0."""
        valet = self.app.screen.query_one("#val", OptionList)
        hornet = valet.content_region.offset - valet.region.offset
        await self.pilot.click(valet, offset=(hornet.x + 2, hornet.y + nummer))
        await self.lugn()

    async def tabba_i_valet(self, nummer: int) -> None:
        """Går till listan i genrevalet med Tab och väljer raden med Enter."""
        await self.tryck("tab", *["down"] * nummer)
        await self.tryck("enter")

    def statusen(self) -> str:
        return str(self.app.screen_stack[0].query_one("#status", Static).content)

    def meddelandena(self) -> list[Notification]:
        """Meddelandena som visas, det äldsta först."""
        return list(self.app._notifications)

    def feltexten(self) -> str:
        """Texten i alla felmeddelanden som visas."""
        return "\n".join(m.message for m in self.meddelandena() if m.severity == "error")

    def ar_igang(self) -> bool:
        return self.app.return_code is None

    def raderna(self) -> list[list[str]]:
        """Låtlistan: markeringen, genren, titeln, artisten och filen."""
        tabellen = self.app.screen_stack[0].query_one(DataTable)
        return [
            [str(cell) for cell in tabellen.get_row_at(nummer)]
            for nummer in range(tabellen.row_count)
        ]

    def kolumnen(self, nummer: int) -> list[str]:
        return [rad[nummer] for rad in self.raderna()]

    def antal_markerade(self) -> int:
        return sum(bool(rad[0]) for rad in self.raderna())

    def sidan(self) -> OptionList:
        """Vänsterlistan med genrerna."""
        return self.app.screen_stack[0].query_one("#genrer", OptionList)

    def sidans_rader(self) -> list[str]:
        return [str(rad.prompt) for rad in self.sidan().options]

    def valets_rader(self) -> list[str]:
        """Raderna i det öppna genrevalet."""
        return list(self.valets_farger())

    def valets_farger(self) -> dict[str, str]:
        """Raderna i det öppna genrevalet, med textens stil."""
        raderna = self.app.screen.query_one("#val", OptionList).options
        return {str(rad.prompt): str(rad.prompt.style) for rad in raderna}

    def rutan_ar_oppen(self) -> bool:
        return len(self.app.screen_stack) > 1


@asynccontextmanager
async def appen_lasande(mapp: Path, sorterat: Path | None = None) -> AsyncIterator[Anvandaren]:
    """Appen direkt efter starten, medan den läser filerna."""
    app = Genreredigerare(mapp, sorterat)
    async with app.run_test(size=(200, 40)) as pilot:
        yield Anvandaren(app, pilot)


@asynccontextmanager
async def appen(mapp: Path, sorterat: Path | None = None) -> AsyncIterator[Anvandaren]:
    """Appen när filerna är lästa."""
    async with appen_lasande(mapp, sorterat) as anvandaren:
        await anvandaren.lugn()
        yield anvandaren
