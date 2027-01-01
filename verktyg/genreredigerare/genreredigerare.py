# SPDX-License-Identifier: GPL-2.0-or-later
"""Redigera genre, titel och artist i lokala ljudfiler. Genren kan ändras på många åt gången.

    genre <mapp>                efter installera.fish
    make genrer MAPP=<mapp>     från klonen

Bara det valda fältet ändras, och med genren också dess signatur. genretaggar.py kontrollerar varje
ändring i en kopia innan originalet skrivs. Varje ändring loggas lokalt i
~/.local/state/genreredigerare/andringar.jsonl.

När genren byts visas taggarna från alla låtar i Sorterat, också när mappen är en annan.
En låt med en genre som inte finns där får förslag, gissade ur de sorterade låtarna och loggen.
En ny genre bekräftas och signeras, så att tjänsten skapar den (FR-016b i specs/002-sortering).
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import ClassVar

from genregissning import UTAN_GENRE, Gissare, tidigare_byten
from genrelatar import (
    OSORTERAT,
    SORTERAT,
    Lat,
    flytta,
    forslag,
    hitta,
    hitta_sorterat,
    las_lat,
    malet_i_osorterat,
    saknade,
    tolka,
)
from genrerutor import Genreval, Textruta
from genretaggar import (
    ARTIST,
    GENRE,
    SIGNATUR,
    TILLSTANDET,
    TITEL,
    Aterstallningsfel,
    Falt,
    Taggfel,
    Varden,
    andra,
    andra_falten,
)
from rich.text import Text
from textual import work
from textual.app import App, ComposeResult
from textual.binding import Binding, BindingType
from textual.containers import Horizontal, Vertical
from textual.widgets import DataTable, Footer, Header, Input, OptionList, Static
from textual.widgets.option_list import Option

# Appen skriver med andra_falten. Skrivproven når andra, för ett enda fält, genom den här modulen.
__all__ = ["Genreredigerare", "andra", "main"]

LOGGEN = Path.home() / TILLSTANDET / "andringar.jsonl"
ETT_AR = 365 * 24 * 3600  # sekunder: ett fel som ska synas tills användaren klickar bort det
Andring = tuple[str, Varden]  # låtens nyckel och de nya värdena
Flytt = tuple[Lat, Path]
Fel = tuple[str, Exception]


def logga(fil: Path, falt: str, fore: list[str], efter: list[str]) -> None:
    LOGGEN.parent.mkdir(parents=True, exist_ok=True)
    rad = {
        "tid": datetime.now().astimezone().isoformat(timespec="seconds"),
        "fil": str(fil),
        "falt": falt,
        "fore": fore,
        "efter": efter,
    }
    with LOGGEN.open("a", encoding="utf8") as ut:
        ut.write(json.dumps(rad, ensure_ascii=False) + "\n")


def logga_andringen(fil: Path, fore: Varden, efter: Varden) -> None:
    """En rad per fält. Signaturen loggas inte."""
    for falt in efter:
        if falt != SIGNATUR:
            logga(fil, falt.namn, fore[falt], efter[falt])


def soktext(lat: Lat) -> str:
    """Det som sökningen letar i, med alla genrer."""
    delarna = (lat.genretext, lat.text(GENRE), lat.titel, lat.text(ARTIST), lat.fil.name)
    return "\n".join(delarna).lower()


def behover_skrivas(lat: Lat, nya: Varden) -> bool:
    """En fil som kan vara skadad skrivs inte, inte heller av ett ångra.

    Samma genre skrivs om: då försvinner ett extra genrefält (gnre) i M4A, som tjänsten läser, och
    en låt som redan har taggen kan signeras.
    """
    if lat.fel:
        return False
    return GENRE in nya or any(lat.varden[falt] != varden for falt, varden in nya.items())


@dataclass
class Utfall[T]:
    """Hur det gick att skriva eller flytta filerna."""

    kvar: list[T]  # det som inte är gjort
    angra: bool
    gjorda: list[T] = field(default_factory=list)  # det som ångrar det gjorda
    felen: list[Fel] = field(default_factory=list)

    def klar(self, denna: T, tillbaka: T) -> None:
        self.kvar.remove(denna)
        self.gjorda.append(tillbaka)

    def nasta_angra(self) -> list[T]:
        """Ett ångra som misslyckades för några filer går att göra om för dem."""
        return self.kvar if self.angra else self.gjorda


class Genreredigerare(App):
    TITLE = "Genreredigerare"
    ENABLE_COMMAND_PALETTE = False
    CSS = """
    #genrer { width: 38; border: round $primary; }
    #hoger { width: 1fr; }
    #latar { height: 1fr; }
    #status { height: 1; padding: 0 1; }
    Genreval, Bekraftelse, Textruta { align: center middle; }
    #textruta { width: 90; height: 9; border: thick $primary; background: $surface; padding: 1; }
    #ruta { width: 64; height: 24; border: thick $primary; background: $surface; padding: 1; }
    #val { height: 1fr; }
    #bekraftelse { width: 78; height: auto; border: thick $primary; background: $surface; }
    #bekraftelse { padding: 1; }
    #bekraftelse Static { margin-bottom: 1; }
    #bekraftelse Static:last-of-type { margin-bottom: 0; }
    """
    BINDINGS: ClassVar[list[BindingType]] = [
        Binding("space", "markera", "Markera"),
        Binding("a", "markera_alla", "Alla/inga"),
        Binding("g", "byt_genre", "Byt genre"),
        Binding("t", "byt_titel", "Titel"),
        Binding("r", "byt_artist", "Artist"),
        Binding("o", "till_osorterat", "Till Osorterat"),
        Binding("slash", "sok", "Sök"),
        Binding("u", "angra", "Ångra senaste"),
        Binding("escape", "till_listan", "Till listan", show=False),
        Binding("q", "quit", "Avsluta"),
    ]

    def __init__(self, mappen: Path, sorterat: Path | None = None) -> None:
        super().__init__()
        self.mappen, self.sorterat = mappen, sorterat
        self.gissare = Gissare([], {}, f"Läser genrerna i {SORTERAT} …", sorterat_ar_last=False)
        self.latar: dict[str, Lat] = {}
        self.markerade: set[str] = set()
        self.vald_genre: str | None = None
        self.genreval: list[str | None] = [None]
        self.senaste: list[Andring] = []
        self.flyttade: list[Flytt] = []
        self.upptagen = True

    def compose(self) -> ComposeResult:
        yield Header()
        with Horizontal():
            yield OptionList(id="genrer")
            with Vertical(id="hoger"):
                yield Input(placeholder="Sök på titel, artist, genre eller filnamn", id="sok")
                yield DataTable(id="latar", cursor_type="row", zebra_stripes=True)
                yield Static("Läser filerna …", id="status")
        yield Footer()

    def on_mount(self) -> None:
        self.sub_title = str(self.mappen)
        tabellen = self.query_one(DataTable)
        for namn, bredd in (("", 2), ("Genre", 36), ("Titel", 36), ("Artist", 28), ("Fil", 50)):
            tabellen.add_column(namn, width=bredd)
        tabellen.focus()
        self.las_in()
        self.las_sorterat()

    def status(self, text: str) -> None:
        self.screen_stack[0].query_one("#status", Static).update(Text(text))

    @work(thread=True)
    def las_in(self) -> None:
        filer = hitta(self.mappen)
        latar = []
        with ThreadPoolExecutor(8) as pool:
            for nummer, lat in enumerate(pool.map(las_lat, filer), 1):
                latar.append(lat)
                if nummer % 20 == 0:
                    self.call_from_thread(self.status, f"Läser {nummer} av {len(filer)} …")
        self.call_from_thread(self.inlast, latar)

    @work(thread=True)
    def las_sorterat(self) -> None:
        """Genretaggarna i hela Sorterat, så att valet inte bara visar dem i den egna mappen."""
        latar: list[Lat] = []
        kallan = f"Hittar inte {SORTERAT}, visar bara genrerna i mappen"
        if self.sorterat is not None:
            with ThreadPoolExecutor(8) as pool:
                latar = list(pool.map(las_lat, hitta(self.sorterat)))
            kallan = f"Genrer från {len(latar)} låtar i {SORTERAT}"
            if olasta := sum(bool(lat.fel) for lat in latar):
                kallan += f", {olasta} gick inte att läsa"
        gissare = Gissare(latar, tidigare_byten(LOGGEN), kallan, self.sorterat is not None)
        self.call_from_thread(self.sorterat_last, gissare)

    def sorterat_last(self, gissare: Gissare) -> None:
        self.gissare = gissare
        self.rita_sidan(self.antal())
        self.rita_latarna()
        for skarmen in self.screen_stack:  # bekräftelsen kan ligga ovanpå genrevalet
            if isinstance(skarmen, Genreval):
                skarmen.nya_genrer(gissare)

    @property
    def sorterade_genrer(self) -> Counter[str]:
        return self.gissare.genrer

    def genrecell(self, lat: Lat) -> Text:
        """Genren, och den troligaste genren i Sorterat när låtens egen inte finns där."""
        if lat.fel:
            return Text(f"FEL: {lat.fel}", style="red")
        cellen = Text(lat.genretext)
        if forslag := self.gissare.forslag([lat]):
            cellen.append(f" → {forslag[0]}?", style="bold cyan")
        return cellen

    def inlast(self, latar: list[Lat]) -> None:
        self.latar = {str(lat.fil): lat for lat in latar}
        self.upptagen = False
        self.rita()

    # Listorna

    def antal(self) -> Counter[str]:
        return Counter(lat.genretext for lat in self.latar.values() if not lat.fel)

    def synliga(self) -> list[str]:
        sokt = self.screen_stack[0].query_one("#sok", Input).value.strip().lower()
        return [
            nyckel
            for nyckel, lat in self.latar.items()
            if self.i_vald_genre(lat) and sokt in soktext(lat)
        ]

    def i_vald_genre(self, lat: Lat) -> bool:
        if self.vald_genre is None:
            return True
        return not lat.fel and lat.genretext == self.vald_genre

    def rita(self) -> None:
        antal = self.antal()
        if self.vald_genre not in antal:
            self.vald_genre = None
        self.rita_sidan(antal)
        self.rita_latarna()

    def rita_sidan(self, antal: Counter[str]) -> None:
        """Mappens genrer, som går att välja, och under dem resten av genrerna i Sorterat."""
        self.genreval = [None, *sorted(antal, key=str.lower)]
        ovriga = sorted(set(self.sorterade_genrer) - set(antal), key=str.lower)
        # Den understa skärmen: rutan för genrevalet kan vara öppen när Sorterat har lästs.
        sidan = self.screen_stack[0].query_one("#genrer", OptionList)
        sidan.clear_options()
        sidan.add_option(Option(f"Alla  ({len(self.latar)})"))
        sidan.add_options([Option(self.sidans_rad(g, antal[g])) for g in self.genreval[1:]])
        if ovriga:
            sidan.add_option(None)
            sidan.add_option(Option(Text(f"Fler genrer i {SORTERAT} (g byter)"), disabled=True))
            sidan.add_options(
                [Option(Text(f"{g}  ({self.sorterade_genrer[g]})"), disabled=True) for g in ovriga]
            )
        sidan.highlighted = self.genreval.index(self.vald_genre)

    def sidans_rad(self, genre: str, antal: int) -> Text:
        """Gul när Sorterat är läst och inte har genren, som kan vara felskriven."""
        avviker = self.sorterade_genrer and genre not in self.sorterade_genrer
        return Text(f"{genre}  ({antal})", style="yellow" if avviker else "")

    def rita_latarna(self) -> None:
        tabellen = self.screen_stack[0].query_one(DataTable)
        rad = tabellen.cursor_row
        tabellen.clear()
        for nyckel in self.synliga():
            lat = self.latar[nyckel]
            tabellen.add_row(
                self.markeringen(nyckel),
                self.genrecell(lat),
                Text(lat.titel),
                Text(lat.text(ARTIST)),
                Text(str(lat.fil.relative_to(self.mappen))),
                key=nyckel,
            )
        if tabellen.row_count:
            tabellen.move_cursor(row=min(rad, tabellen.row_count - 1))
        self.visa_antal()

    def markeringen(self, nyckel: str) -> Text:
        return Text("●" if nyckel in self.markerade else "")

    def visa_antal(self) -> None:
        visas = self.screen_stack[0].query_one(DataTable).row_count
        self.status(f"{visas} visas   {len(self.markerade)} markerade")

    def under_markoren(self) -> str | None:
        tabellen = self.query_one(DataTable)
        if not tabellen.row_count:
            return None
        return tabellen.coordinate_to_cell_key(tabellen.cursor_coordinate).row_key.value

    def on_option_list_option_selected(self, handelse: OptionList.OptionSelected) -> None:
        self.vald_genre = self.genreval[handelse.option_index]
        self.markerade.clear()
        self.rita_latarna()
        self.query_one(DataTable).focus()

    def on_input_changed(self, handelse: Input.Changed) -> None:
        if handelse.input.id == "sok":
            self.markerade.clear()
            self.rita_latarna()

    def on_input_submitted(self) -> None:
        self.query_one(DataTable).focus()

    def on_data_table_row_selected(self) -> None:
        self.action_byt_genre()

    # Kommandona

    def action_sok(self) -> None:
        self.query_one("#sok").focus()

    def action_till_listan(self) -> None:
        self.query_one(DataTable).focus()

    def action_markera(self) -> None:
        nyckel = self.under_markoren()
        if nyckel is None or self.latar[nyckel].fel:
            return
        self.markerade ^= {nyckel}
        tabellen = self.query_one(DataTable)
        tabellen.update_cell_at((tabellen.cursor_row, 0), self.markeringen(nyckel))
        tabellen.action_cursor_down()
        self.visa_antal()

    def action_markera_alla(self) -> None:
        alla = {nyckel for nyckel in self.synliga() if not self.latar[nyckel].fel}
        self.markerade = set() if alla <= self.markerade else alla
        self.rita_latarna()

    def valda(self) -> list[str]:
        """De markerade låtarna, eller den under markören. Tom när något annat pågår."""
        if self.upptagen:
            self.notify("Vänta tills det pågående är klart.", severity="warning")
            return []
        under = self.under_markoren()
        valda = [n for n in self.latar if n in self.markerade] or ([under] if under else [])
        return [nyckel for nyckel in valda if not self.latar[nyckel].fel]

    def action_byt_titel(self) -> None:
        self.byt_text(TITEL)

    def action_byt_artist(self) -> None:
        self.byt_text(ARTIST)

    def byt_text(self, falt: Falt) -> None:
        valda = self.valda()
        if len(valda) > 1:
            self.notify(f"Ändra {falt.namn} på en låt i taget.", severity="warning")
        if len(valda) != 1:
            return
        nyckel, lat = valda[0], self.latar[valda[0]]

        def klart(text: str | None) -> None:
            if text is None:
                return
            varden = tolka(lat, falt, text)
            if not any(varden):
                self.notify(f"Fältet {falt.namn} får inte vara tomt.", severity="warning")
                return
            self.upptagen = True
            self.skriv([(nyckel, {falt: varden})], angra=False)

        rubrik = f"Ny {falt.namn} för {lat.fil.name}"
        if len(lat.varden[falt]) > 1:
            rubrik += "\nFlera värden skiljs åt med ;"
        self.push_screen(Textruta(rubrik, forslag(lat, falt)), klart)

    def action_byt_genre(self) -> None:
        valda = self.valda()
        if not valda:
            return
        forsta = self.latar[valda[0]]
        rubrik = f"Ny genre för {forsta.titel or forsta.fil.name} (nu {forsta.genretext})"
        if len(valda) > 1:
            rubrik = f"Ny genre för {len(valda)} låtar"

        def klart(nya: Varden | None) -> None:
            if nya:
                self.upptagen = True
                self.skriv([(nyckel, nya) for nyckel in valda], angra=False)

        genrer = self.antal()
        del genrer[UTAN_GENRE]
        latarna = [self.latar[nyckel] for nyckel in valda]
        self.push_screen(Genreval(genrer, self.gissare, latarna, rubrik), klart)

    def action_till_osorterat(self) -> None:
        flyttar, felen = [], []
        for nyckel in self.valda():
            lat = self.latar[nyckel]
            try:
                if tomma := saknade(lat):
                    raise Taggfel(f"saknar {', '.join(tomma)}, så den skulle inte gå att sortera")
                flyttar.append((lat, malet_i_osorterat(lat.fil)))
            except Taggfel as fel:
                felen.append((lat.fil.name, fel))
        if flyttar:
            self.upptagen = True
            self.flytta_filer(flyttar, angra=False)
        self.visa_fel(felen)

    @work(thread=True)
    def flytta_filer(self, flyttar: list[Flytt], angra: bool) -> None:
        utfall = Utfall(list(flyttar), angra)
        for lat, till in flyttar:
            fran = lat.fil
            try:
                flytta(fran, till)
                utfall.klar((lat, till), (lat, fran))
                lat.fil = till
                logga(till, "mapp", [str(fran.parent)], [str(till.parent)])
            except Exception as fel:  # noqa: BLE001 - ett fel ska inte stoppa de andra filerna
                utfall.felen.append((fran.name, fel))
        self.call_from_thread(self.flyttat, utfall)

    def byt_platser(self, gjorda: list[Flytt]) -> None:
        """De flyttade låtarna får sin nya plats i listan, eller försvinner ur den."""
        for lat, fran in gjorda:
            self.latar.pop(str(fran), None)
            if lat.fil.is_relative_to(self.mappen):
                self.latar[str(lat.fil)] = lat
        self.latar = dict(sorted(self.latar.items(), key=lambda par: par[1].fil))

    def flyttat(self, utfall: Utfall[Flytt]) -> None:
        self.byt_platser(utfall.gjorda)
        if utfall.gjorda or utfall.angra:
            self.flyttade, self.senaste = utfall.nasta_angra(), []
        self.rita_om_efter_arbetet()
        if utfall.gjorda:
            hur = "tillbakaflyttade" if utfall.angra else f"flyttade till {OSORTERAT}"
            self.notify(f"{len(utfall.gjorda)} {hur}", markup=False)
        self.visa_fel(utfall.felen)

    def rita_om_efter_arbetet(self) -> None:
        self.upptagen = False
        self.markerade.clear()
        self.rita()

    def action_angra(self) -> None:
        finns_att_angra = bool(self.senaste or self.flyttade)
        if self.upptagen or not finns_att_angra:
            self.notify("Det finns inget att ångra.")
            return
        self.upptagen = True
        if self.flyttade:
            self.flytta_filer(self.flyttade, angra=True)
            return
        self.skriv(self.senaste, angra=True)

    async def action_quit(self) -> None:
        """Både q och Textuals egen tangent Ctrl+Q."""
        if self.upptagen and self.latar:
            self.notify("Vänta tills filerna är skrivna.", severity="warning")
            return
        self.exit()

    @work(thread=True)
    def skriv(self, andringar: list[Andring], angra: bool) -> None:
        utfall = Utfall(list(andringar), angra)
        for nummer, andringen in enumerate(andringar, 1):
            self.call_from_thread(self.status, f"Skriver {nummer} av {len(andringar)} …")
            nyckel, nya = andringen
            lat = self.latar[nyckel]
            if not behover_skrivas(lat, nya):
                utfall.kvar.remove(andringen)
                continue
            try:
                fore = andra_falten(lat.fil, nya)
                utfall.klar(andringen, (nyckel, fore))
                lat.varden.update(nya)
                logga_andringen(lat.fil, fore, nya)
            except Exception as fel:  # noqa: BLE001 - en trasig fil ska inte stoppa de andra
                utfall.felen.append((lat.fil.name, fel))
                if isinstance(fel, Aterstallningsfel):
                    lat.fel = "kan vara skadad, den orörda låten finns i mappen raddade"
        self.call_from_thread(self.skrivet, utfall)

    def skrivet(self, utfall: Utfall[Andring]) -> None:
        if utfall.gjorda or utfall.angra:
            self.senaste, self.flyttade = utfall.nasta_angra(), []
        self.rita_om_efter_arbetet()
        hur = "återställda" if utfall.angra else "ändrade"
        self.notify(f"{len(utfall.gjorda)} {hur}", markup=False)
        self.visa_fel(utfall.felen)

    def visa_fel(self, felen: list[Fel]) -> None:
        """Alla filer som kan vara skadade först, tills användaren klickar bort dem."""
        skadade = [fel for fel in felen if isinstance(fel[1], Aterstallningsfel)]
        ovriga = [fel for fel in felen if fel not in skadade]
        self.visa_felruta(skadade, f"{len(skadade)} kan vara skadade", ETT_AR)
        self.visa_felruta(ovriga[:5], f"{len(ovriga)} fel", 20)

    def visa_felruta(self, felen: list[Fel], rubrik: str, sekunder: float) -> None:
        if felen:
            texten = "\n".join(f"{namn}: {fel}" for namn, fel in felen)
            self.notify(texten, title=rubrik, severity="error", timeout=sekunder, markup=False)


def main() -> None:
    tolk = argparse.ArgumentParser(
        description="Redigera genre, titel och artist i lokala ljudfiler."
    )
    tolk.add_argument("mapp", type=Path, help="mappen med låtarna, undermappar är med")
    tolk.add_argument(
        "--sorterat",
        type=Path,
        help="mappen som genrerna i valet hämtas från, annars hittas Sorterat automatiskt",
    )
    val = tolk.parse_args()
    mappen = val.mapp.expanduser().resolve()
    if not mappen.is_dir():
        sys.exit(f"{mappen} är ingen mapp.")
    sorterat = val.sorterat.expanduser().resolve() if val.sorterat else hitta_sorterat(mappen)
    if sorterat is not None and not sorterat.is_dir():
        sys.exit(f"{sorterat} är ingen mapp.")
    Genreredigerare(mappen, sorterat).run()


if __name__ == "__main__":
    main()
