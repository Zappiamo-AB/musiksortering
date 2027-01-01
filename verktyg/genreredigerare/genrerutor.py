# SPDX-License-Identifier: GPL-2.0-or-later
"""Rutorna som öppnas över listan: genrevalet, bekräftelsen av en ny genre, och texten för en titel
eller artist."""

from __future__ import annotations

from collections import Counter
from typing import ClassVar

from genregissning import Gissare
from genrelatar import SORTERAT, Lat
from genretaggar import GENRE, SIGNATUR, Varden
from nya_genrer import ar_other, genren_ur_taggen, signaturen
from rich.text import Text
from textual.app import ComposeResult
from textual.binding import Binding, BindingType
from textual.containers import Vertical
from textual.screen import ModalScreen
from textual.widgets import Input, OptionList, Static
from textual.widgets.option_list import Option


class Bekraftelse(ModalScreen[bool]):
    """Visar vad en genretagg som inte finns i Sorterat leder till, innan den skrivs (FR-016b)."""

    BINDINGS: ClassVar[list[BindingType]] = [
        Binding("enter", "bekrafta", "Bekräfta"),
        Binding("escape", "avbryt", "Ändra"),
    ]

    def __init__(self, genretagg: str, sorterat_ar_last: bool) -> None:
        super().__init__()
        self.genretagg, self.sorterat_ar_last = genretagg, sorterat_ar_last
        self.genren = genren_ur_taggen(genretagg)

    def compose(self) -> ComposeResult:
        with Vertical(id="bekraftelse"):
            for stycket in self.styckena():
                yield Static(Text(stycket))

    def styckena(self) -> list[str]:
        if ar_other(self.genretagg):
            return [
                f"{self.genretagg} skapar aldrig en genre",
                "Låten hamnar i Manuell hantering när den sorteras.",
                "Enter skriv taggen   Esc ändra",
            ]
        kan_finnas = f"{SORTERAT} är inte läst, så genren kan redan finnas."
        osakerheten = [] if self.sorterat_ar_last else [kan_finnas]
        if self.genren is None:
            return [
                f"{self.genretagg} skapar ingen ny genre",
                "En ny genre börjar med en siffra och ett mellanslag: 1 HOUSE ORKESTER.",
                *osakerheten,
                "Esc ändra",
            ]
        return [
            f"Ny genre: {self.genretagg}",
            f"Mappen blir: {SORTERAT}/{self.genren}",
            "Det första ordet blir den yttre mappen och resten undermappen.",
            "Hör orden ihop? Skriv bindestreck: 3 HIP-HOP ger Hip-hop.",
            "Finns genren redan med ett annat skrivsätt används den.",
            *osakerheten,
            "Enter skapa genren   Esc ändra",
        ]

    def action_bekrafta(self) -> None:
        if self.genren is not None:
            self.dismiss(True)

    def action_avbryt(self) -> None:
        self.dismiss(False)


class Genreval(ModalScreen[Varden | None]):
    """Välj en befintlig genretagg, eller skriv en ny, som bekräftas och signeras."""

    BINDINGS: ClassVar[list[BindingType]] = [Binding("escape", "avbryt", "Avbryt")]

    def __init__(self, har: Counter[str], gissare: Gissare, latar: list[Lat], rubrik: str) -> None:
        super().__init__()
        self.har, self.gissare, self.latar, self.rubrik = har, gissare, latar, rubrik
        self.forslag = gissare.forslag(latar)
        self.val: list[str] = []

    def compose(self) -> ComposeResult:
        with Vertical(id="ruta"):
            yield Static(Text(self.rubrik))
            yield Input(placeholder="Sök, eller skriv en ny genretagg", id="nytt")
            yield OptionList(id="val")
            yield Static(Text(self.gissare.kallan), id="kallan")
            yield Static("↑↓ välj   Enter använd   Esc avbryt")

    def on_mount(self) -> None:
        self.fyll("")
        self.query_one("#nytt").focus()

    def nya_genrer(self, gissare: Gissare) -> None:
        """Sorterat blev läst medan rutan var öppen."""
        self.gissare, self.forslag = gissare, gissare.forslag(self.latar)
        self.query_one("#kallan", Static).update(Text(gissare.kallan))
        self.fyll(self.query_one("#nytt", Input).value)

    def raden(self, genre: str) -> Text:
        sorterat = self.gissare.genrer
        if genre in self.forslag:
            return Text(f"★ {genre}  (förslag, {sorterat[genre]})", style="bold cyan")
        if genre in sorterat:
            return Text(f"{genre}  ({sorterat[genre]})")
        return Text(f"{genre}  ({self.har[genre]}, finns inte i {SORTERAT})", style="yellow")

    def traffar(self, text: str) -> list[str]:
        """Genrerna som innehåller texten: först den exakta, sedan förslagen och sedan resten."""
        alla = sorted({*self.har, *self.gissare.genrer}, key=str.lower)
        ordning = dict.fromkeys([g for g in alla if g == text] + self.forslag + alla)
        return [genre for genre in ordning if text.lower() in genre.lower()]

    def fyll(self, text: str) -> None:
        text = text.strip()
        self.val = self.traffar(text)
        rader = [self.raden(g) for g in self.val]
        if text and text not in self.val:
            self.val.append(text)
            rader.append(Text(f"+ Skapa ny: {text}", style="bold green"))
        lista = self.query_one("#val", OptionList)
        lista.clear_options()
        lista.add_options([Option(rad) for rad in rader])
        lista.highlighted = 0 if rader else None

    def valj(self, genre: str) -> None:
        """En genre i Sorterat väljs direkt, utan signatur. En ny visas först i bekräftelsen."""
        if genre in self.gissare.genrer:
            self.dismiss({GENRE: [genre], SIGNATUR: []})
            return

        def klart(bekraftad: bool | None) -> None:
            if bekraftad:
                signatur = [] if ar_other(genre) else [signaturen(genre)]
                self.dismiss({GENRE: [genre], SIGNATUR: signatur})

        self.app.push_screen(Bekraftelse(genre, self.gissare.sorterat_ar_last), klart)

    # Händelserna stoppas här. Annars når de också appen, som byter filtret i listan under rutan.

    def on_input_changed(self, handelse: Input.Changed) -> None:
        handelse.stop()
        self.fyll(handelse.value)

    def on_key(self, handelse) -> None:
        if handelse.key in ("up", "down") and self.query_one("#nytt").has_focus:
            lista = self.query_one("#val", OptionList)
            lista.action_cursor_up() if handelse.key == "up" else lista.action_cursor_down()
            handelse.stop()

    def on_input_submitted(self, handelse: Input.Submitted) -> None:
        handelse.stop()
        plats = self.query_one("#val", OptionList).highlighted
        if plats is not None:
            self.valj(self.val[plats])

    def on_option_list_option_selected(self, handelse: OptionList.OptionSelected) -> None:
        handelse.stop()
        self.valj(self.val[handelse.option_index])

    def action_avbryt(self) -> None:
        self.dismiss(None)


class Textruta(ModalScreen[str | None]):
    """Skriv en ny titel eller artist för en låt."""

    BINDINGS: ClassVar[list[BindingType]] = [Binding("escape", "avbryt", "Avbryt")]

    def __init__(self, rubrik: str, text: str) -> None:
        super().__init__()
        self.rubrik, self.text = rubrik, text

    def compose(self) -> ComposeResult:
        with Vertical(id="textruta"):
            yield Static(Text(self.rubrik))
            yield Input(self.text, id="text", select_on_focus=False)
            yield Static("Enter spara   Esc avbryt")

    def on_input_submitted(self, handelse: Input.Submitted) -> None:
        handelse.stop()
        self.dismiss(handelse.value)

    def action_avbryt(self) -> None:
        self.dismiss(None)
