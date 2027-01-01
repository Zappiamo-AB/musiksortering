# SPDX-License-Identifier: GPL-2.0-or-later
"""Rutorna som öppnas över listan: genrevalet, bekräftelsen av en ny genre, flytten av en låt vars
genre inte är skapad, och texten för en titel eller artist."""

from __future__ import annotations

from collections import Counter
from enum import Enum
from typing import ClassVar

from genregissning import Gissare
from genrelatar import FLYTTBARA, SORTERAT, Lat
from genretaggar import GENRE, SIGNATUR, Varden
from nya_genrer import ar_other, genren_att_skapa, genren_ur_taggen, signeringen
from rich.text import Text
from textual.app import ComposeResult
from textual.binding import Binding, BindingType
from textual.containers import Vertical
from textual.screen import ModalScreen
from textual.widgets import Input, OptionList, Static
from textual.widgets.option_list import Option

KAN_FINNAS = f"{SORTERAT} är inte läst, så genren kan redan finnas."
FLEST_TAGGAR = 3  # så många taggar nämner rutan vid flytten


def latar_i_ord(antal: int) -> str:
    return "1 låt" if antal == 1 else f"{antal} låtar"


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
        osakerheten = [] if self.sorterat_ar_last else [KAN_FINNAS]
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


class Flyttval(Enum):
    """Vad användaren valde i rutan vid flytten. Ett avbrott är inget val."""

    SKAPA = "skapa genrerna och flytta"
    FLYTTA = "flytta ändå"


class Flyttruta(ModalScreen[Flyttval | None]):
    """Säger före flytten att låtarnas genrer inte är skapade (FR-016c)."""

    BINDINGS: ClassVar[list[BindingType]] = [
        Binding("enter", "skapa", "Skapa och flytta"),
        Binding("f", "flytta", "Flytta ändå"),
        Binding("escape", "avbryt", "Avbryt"),
    ]

    def __init__(self, taggarna: Counter[str], sorterat_ar_last: bool) -> None:
        """Taggarna som inte är skapade, med antalet låtar som har dem."""
        super().__init__()
        self.taggarna, self.sorterat_ar_last = taggarna, sorterat_ar_last
        self.genrerna = {taggen: genren_att_skapa(taggen) for taggen in taggarna}
        self.gar_att_skapa = None not in self.genrerna.values()

    def compose(self) -> ComposeResult:
        with Vertical(id="bekraftelse"):
            for stycket in self.styckena():
                yield Static(Text(stycket))

    def styckena(self) -> list[str]:
        osakerheten = [] if self.sorterat_ar_last else [KAN_FINNAS]
        return [*self.taggstyckena(), *osakerheten, *self.foljden()]

    def taggstyckena(self) -> list[str]:
        if len(self.genrerna) == 1:
            [(taggen, genren)] = self.genrerna.items()
            if genren is None:
                return [f"{taggen} finns inte i {SORTERAT} och kan inte bli en genre"]
            return [f"{taggen} finns inte i {SORTERAT} än", f"Mappen blir: {SORTERAT}/{genren}"]
        latarna = latar_i_ord(self.taggarna.total())
        rubriken = f"{latarna} har {len(self.genrerna)} genretaggar som inte finns i {SORTERAT} än"
        if len(self.genrerna) <= FLEST_TAGGAR:
            return [rubriken, "\n".join(map(self.taggraden, self.genrerna))]
        return [rubriken] if self.gar_att_skapa else [rubriken, self.omojliga()]

    def omojliga(self) -> str:
        """De första taggarna som inte kan bli en genre, och antalet resten."""
        taggarna = [taggen for taggen, genren in self.genrerna.items() if genren is None]
        resten = len(taggarna) - FLEST_TAGGAR
        slutet = f" och {resten} till" if resten > 0 else ""
        return f"Kan inte bli en genre: {', '.join(taggarna[:FLEST_TAGGAR])}{slutet}"

    def taggraden(self, taggen: str) -> str:
        genren = self.genrerna[taggen]
        foljden = "kan inte bli en genre" if genren is None else f"{SORTERAT}/{genren}"
        return f"{taggen}: {foljden}"

    def foljden(self) -> list[str]:
        """Vart låtarna troligen går, och valen som finns."""
        latarna = "låten" if self.taggarna.total() == 1 else "låtarna"
        hamnar = f"hamnar {latarna} troligen i {FLYTTBARA[0]} igen."
        if not self.gar_att_skapa:
            return [
                f"Vid en flytt {hamnar}",
                "Avbryt och byt genre med g.",
                "f flytta ändå   Esc avbryt",
            ]
        genrerna = "genren" if len(self.genrerna) == 1 else "genrerna"
        return [
            f"Utan att {genrerna} skapas {hamnar}",
            f"Enter skapa {genrerna} och flytta   f flytta ändå   Esc avbryt",
        ]

    def action_skapa(self) -> None:
        if self.gar_att_skapa:
            self.dismiss(Flyttval.SKAPA)

    def action_flytta(self) -> None:
        self.dismiss(Flyttval.FLYTTA)

    def action_avbryt(self) -> None:
        self.dismiss(None)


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
        antal = self.har[genre]
        if genren_att_skapa(genre) is None:
            return Text(f"{genre}  ({antal}, kan inte bli en genre)", style="yellow")
        return Text(
            f"+ Skapa genren: {genre}  ({latar_i_ord(antal)} har taggen)", style="bold green"
        )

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
                utan_signatur: Varden = {GENRE: [genre], SIGNATUR: []}
                self.dismiss(utan_signatur if ar_other(genre) else signeringen(genre, [genre]))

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
