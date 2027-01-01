#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["textual==8.2.8", "mutagen==1.48.1"]
# ///
"""Redigera genre, titel och artist i lokala ljudfiler. Genren kan ändras på många åt gången.

    uv run genreredigerare.py <mapp>

Bara det valda fältet ändras. Ändringen görs först i en kopia, som kontrolleras (rätt värde, alla
andra taggar lika, samma längd) innan originalet skrivs. Varje ändring loggas lokalt i
~/.local/state/genreredigerare/andringar.jsonl.

När genren byts visas taggarna från alla låtar i Sorterat, också när mappen är en annan.
En låt med en genre som inte finns där får förslag, gissade ur de sorterade låtarna och loggen.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

import mutagen
from genregissning import UTAN_GENRE, Gissare, tidigare_byten
from mutagen.aiff import AIFF
from mutagen.id3 import ID3, TCON, TIT2, TPE1, TXXX, TextFrame
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4
from mutagen.wave import WAVE
from rich.text import Text
from textual import work
from textual.app import App, ComposeResult
from textual.binding import Binding
from textual.containers import Horizontal, Vertical
from textual.screen import ModalScreen
from textual.widgets import DataTable, Footer, Header, Input, OptionList, Static
from textual.widgets.option_list import Option

ANDELSER = {".mp3", ".flac", ".m4a", ".aif", ".aiff", ".wav", ".ogg"}
MED_ID3 = {".mp3": MP3, ".aif": AIFF, ".aiff": AIFF, ".wav": WAVE}
OSORTERAT = "Osorterat"
SORTERAT = "Sorterat"
SORTERAT_I_DRIVE = "Library/CloudStorage/GoogleDrive-*/*/Musiksortering/Sorterat"
FLYTTBARA = ("Manuell hantering", "Dubbletter")
LOGGEN = Path.home() / ".local/state/genreredigerare/andringar.jsonl"


# --- Filerna -------------------------------------------------------------------------------------


class Taggfel(Exception):
    """Filen går inte att läsa eller ändra säkert."""


@dataclass(frozen=True)
class Falt:
    """Ett fält som går att ändra, med namnet i varje taggformat."""

    namn: str
    ram: type[TextFrame]
    mp4: str
    vorbis: str

    def nyckel(self, ljud) -> str:
        if isinstance(ljud.tags, ID3):
            return self.ram.__name__
        return self.mp4 if isinstance(ljud, MP4) else self.vorbis


GENRE = Falt("genre", TCON, "\xa9gen", "genre")
TITEL = Falt("titel", TIT2, "\xa9nam", "title")
ARTIST = Falt("artist", TPE1, "\xa9ART", "artist")


def oppna(fil: Path):
    """Öppnar filen utan att byta ID3-version: en fil med ID3v2.3 behåller den."""
    klass = MED_ID3.get(fil.suffix.lower())
    if klass is None:
        ljud = mutagen.File(fil)
    else:
        ljud = klass(fil)
        if ljud.tags is not None and ljud.tags.version < (2, 4, 0):
            ljud = klass(fil, v2_version=3)
    if ljud is None:
        raise Taggfel("okänt ljudformat")
    return ljud


def las_falt(ljud, falt: Falt) -> list[str]:
    if ljud.tags is None:
        return []
    varden = ljud.tags.get(falt.nyckel(ljud), [])
    return [str(varde) for varde in (varden.text if isinstance(varden, TextFrame) else varden)]


KODNINGEN = re.compile(r"encoding=<Encoding\.\w+: \d+>, ")


def ar_tomt(ram) -> bool:
    """Ett textfält utan text, som försvinner när taggen skrivs. TXXX har ett eget namn och räknas."""
    return isinstance(ram, TextFrame) and not isinstance(ram, TXXX) and not any(map(str, ram.text))


def ovriga_taggar(ljud, falt: Falt) -> Counter[tuple[str, str]]:
    """Alla fält utom `falt`, med namn och värde. Också cue points (GEOB i ID3) och bilder.

    Textens kodning räknas inte: ID3v2.3 med UTF-8 skrivs om till UTF-16 med samma text. Tomma
    textfält räknas inte heller.
    """
    if ljud.tags is None:
        return Counter()
    undantaget = falt.nyckel(ljud)
    if isinstance(ljud.tags, ID3):
        falten = [
            (namn, KODNINGEN.sub("", repr(ram)))
            for namn, ram in ljud.tags.items()
            if namn != undantaget and not ar_tomt(ram)
        ]
        langd = 3 if ljud.tags.version < (2, 3, 0) else 4
        okanda = [(r[:langd].decode("latin-1"), repr(r)) for r in ljud.tags.unknown_frames]
        return Counter(falten + okanda)
    falten = [
        (n, repr(v)) for n, v in dict(ljud.tags).items() if n.lower() != undantaget.lower()
    ]
    bilder = [("bild", repr(bild.data)) for bild in getattr(ljud, "pictures", [])]
    return Counter(falten + bilder)


def satt_falt(fil: Path, falt: Falt, varden: list[str]) -> None:
    ljud = oppna(fil)
    if ljud.tags is None:
        ljud.add_tags()
    nyckel = falt.nyckel(ljud)
    if isinstance(ljud.tags, ID3):
        gammal = ljud.tags.version < (2, 4, 0)
        ljud.tags.delall(nyckel)
        if varden:
            ljud.tags.add(falt.ram(encoding=1 if gammal else 3, text=varden))
        ljud.save(v2_version=3 if gammal else 4, v23_sep=None)
        return
    if varden:
        ljud.tags[nyckel] = varden
    elif nyckel in ljud.tags:
        del ljud.tags[nyckel]
    ljud.save()


def _skriv_over(original: Path, kalla: Path) -> None:
    """Skriver innehållet i samma fil, så att Google Drive ser en ändring och inte en ny fil."""
    with kalla.open("rb") as inn, original.open("r+b") as ut:
        shutil.copyfileobj(inn, ut, 1024 * 1024)
        ut.truncate()
        ut.flush()
        os.fsync(ut.fileno())


def andra(fil: Path, falt: Falt, varden: list[str]) -> list[str]:
    """Ändrar fältet via en kontrollerad kopia. Ger värdena som filen hade före."""
    with tempfile.TemporaryDirectory(prefix="genre-") as katalog:
        orord = Path(katalog) / f"orord{fil.suffix}"
        kopia = Path(katalog) / f"kopia{fil.suffix}"
        fore_stat = fil.stat()
        shutil.copyfile(fil, orord)
        shutil.copyfile(orord, kopia)
        fore = oppna(orord)
        fore_varden = las_falt(fore, falt)
        satt_falt(kopia, falt, varden)
        efter = oppna(kopia)
        if las_falt(efter, falt) != varden:
            raise Taggfel(f"fältet {falt.namn} blev inte rätt i kopian, filen är orörd")
        taggar_fore, taggar_efter = ovriga_taggar(fore, falt), ovriga_taggar(efter, falt)
        if taggar_fore != taggar_efter:
            skillnaden = (taggar_fore - taggar_efter) + (taggar_efter - taggar_fore)
            falten = ", ".join(sorted({namn for namn, _ in skillnaden}))
            raise Taggfel(f"andra taggar skulle ha ändrats ({falten}), filen är orörd")
        if abs(fore.info.length - efter.info.length) > 0.01:
            raise Taggfel("ljudets längd skulle ha ändrats, filen är orörd")
        nu = fil.stat()
        if (nu.st_size, nu.st_mtime_ns) != (fore_stat.st_size, fore_stat.st_mtime_ns):
            raise Taggfel("filen ändrades av något annat under tiden, den är orörd")
        try:
            _skriv_over(fil, kopia)
        except BaseException:
            _skriv_over(fil, orord)
            raise
    return fore_varden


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


def logga(fil: Path, falt: str, fore: list[str], efter: list[str]) -> None:
    LOGGEN.parent.mkdir(parents=True, exist_ok=True)
    rad = {"tid": datetime.now().astimezone().isoformat(timespec="seconds"), "fil": str(fil),
           "falt": falt, "fore": fore, "efter": efter}
    with LOGGEN.open("a", encoding="utf8") as ut:
        ut.write(json.dumps(rad, ensure_ascii=False) + "\n")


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
        return "; ".join(self.varden.get(GENRE, [])).strip() or UTAN_GENRE


BPM = ("TBPM", "tmpo", "bpm")
AR = ("TDRC", "TYER", "\xa9day", "date")


def forsta_vardet(ljud, nycklar: tuple[str, ...]) -> str:
    """Det första värdet bland fälten, som bara läses för gissningen."""
    for nyckel in nycklar if ljud.tags is not None else ():
        try:
            varden = ljud.tags.get(nyckel)
        except (KeyError, ValueError):  # Vorbis godtar inte alla tecken i namnet
            continue
        if varden:
            return str(varden.text[0] if isinstance(varden, TextFrame) else varden[0])
    return ""


def las_lat(fil: Path) -> Lat:
    try:
        ljud = oppna(fil)
        varden = {falt: las_falt(ljud, falt) for falt in (GENRE, TITEL, ARTIST)}
        return Lat(fil, varden, langd=ljud.info.length, bpm=forsta_vardet(ljud, BPM),
                   ar=forsta_vardet(ljud, AR))
    except Exception as fel:  # en trasig fil ska inte stoppa listan
        return Lat(fil, fel=str(fel) or type(fel).__name__)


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
        fil for fil in mappen.rglob("*")
        if fil.suffix.lower() in ANDELSER and not fil.name.startswith(".")
        and fil.is_file() and not fil.is_symlink()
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


# --- Appen ---------------------------------------------------------------------------------------


class Genreval(ModalScreen[str | None]):
    """Välj en befintlig genretagg, eller skriv en ny."""

    BINDINGS = [Binding("escape", "avbryt", "Avbryt")]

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

    def on_input_changed(self, handelse: Input.Changed) -> None:
        self.fyll(handelse.value)

    def on_key(self, handelse) -> None:
        if handelse.key in ("up", "down") and self.query_one("#nytt").has_focus:
            lista = self.query_one("#val", OptionList)
            lista.action_cursor_up() if handelse.key == "up" else lista.action_cursor_down()
            handelse.stop()

    def on_input_submitted(self) -> None:
        plats = self.query_one("#val", OptionList).highlighted
        if plats is not None:
            self.dismiss(self.val[plats])

    def on_option_list_option_selected(self, handelse: OptionList.OptionSelected) -> None:
        self.dismiss(self.val[handelse.option_index])

    def action_avbryt(self) -> None:
        self.dismiss(None)


class Textruta(ModalScreen[str | None]):
    """Skriv en ny titel eller artist för en låt."""

    BINDINGS = [Binding("escape", "avbryt", "Avbryt")]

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


class Genreredigerare(App):
    TITLE = "Genreredigerare"
    ENABLE_COMMAND_PALETTE = False
    CSS = """
    #genrer { width: 38; border: round $primary; }
    #hoger { width: 1fr; }
    #latar { height: 1fr; }
    #status { height: 1; padding: 0 1; }
    Genreval, Textruta { align: center middle; }
    #textruta { width: 90; height: 9; border: thick $primary; background: $surface; padding: 1; }
    #ruta { width: 64; height: 24; border: thick $primary; background: $surface; padding: 1; }
    #val { height: 1fr; }
    """
    BINDINGS = [
        Binding("space", "markera", "Markera"),
        Binding("a", "markera_alla", "Alla/inga"),
        Binding("g", "byt_genre", "Byt genre"),
        Binding("t", "byt_titel", "Titel"),
        Binding("r", "byt_artist", "Artist"),
        Binding("o", "till_osorterat", "Till Osorterat"),
        Binding("slash", "sok", "Sök"),
        Binding("u", "angra", "Ångra senaste"),
        Binding("escape", "till_listan", "Till listan", show=False),
        Binding("q", "avsluta", "Avsluta"),
    ]

    def __init__(self, mappen: Path, sorterat: Path | None = None) -> None:
        super().__init__()
        self.mappen, self.sorterat = mappen, sorterat
        self.gissare = Gissare([], {}, f"Läser genrerna i {SORTERAT} …")
        self.latar: dict[str, Lat] = {}
        self.markerade: set[str] = set()
        self.vald_genre: str | None = None
        self.genreval: list[str | None] = [None]
        self.senaste: list[tuple[str, Falt, list[str]]] = []
        self.flyttade: list[tuple[Path, Lat]] = []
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
        self.call_from_thread(self.sorterat_last, Gissare(latar, tidigare_byten(LOGGEN), kallan))

    def sorterat_last(self, gissare: Gissare) -> None:
        self.gissare = gissare
        self.rita_sidan(self.antal())
        self.rita_latarna()
        if isinstance(self.screen, Genreval):
            self.screen.nya_genrer(gissare)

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
            nyckel for nyckel, lat in self.latar.items()
            if (self.vald_genre is None or (not lat.fel and lat.genretext == self.vald_genre))
            and sokt in f"{lat.genretext}\n{lat.text(TITEL)}\n{lat.text(ARTIST)}\n{lat.fil.name}".lower()
        ]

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
            sidan.add_options([
                Option(Text(f"{g}  ({self.sorterade_genrer[g]})"), disabled=True) for g in ovriga
            ])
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
                Text("●" if nyckel in self.markerade else ""), self.genrecell(lat), Text(lat.titel),
                Text(lat.text(ARTIST)), Text(str(lat.fil.relative_to(self.mappen))), key=nyckel,
            )
        if tabellen.row_count:
            tabellen.move_cursor(row=min(rad, tabellen.row_count - 1))
        self.visa_antal()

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
        tabellen.update_cell_at((tabellen.cursor_row, 0), Text("●" if nyckel in self.markerade else ""))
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
            self.skriv([(nyckel, falt, varden)], angra=False)

        rubrik = f"Ny {falt.namn} för {lat.fil.name}"
        if len(lat.varden[falt]) > 1:
            rubrik += "\nFlera värden skiljs åt med ;"
        self.push_screen(Textruta(rubrik, forslag(lat, falt)), klart)

    def action_byt_genre(self) -> None:
        valda = self.valda()
        if not valda:
            return
        forsta = self.latar[valda[0]]
        rubrik = (f"Ny genre för {len(valda)} låtar" if len(valda) > 1
                  else f"Ny genre för {forsta.text(TITEL) or forsta.fil.name} (nu {forsta.genretext})")

        def klart(genre: str | None) -> None:
            if genre:
                self.upptagen = True
                self.skriv([(nyckel, GENRE, [genre]) for nyckel in valda], angra=False)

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
                felen.append(f"{lat.fil.name}: {fel}")
        if flyttar:
            self.upptagen = True
            self.flytta_filer(flyttar, angra=False)
        self.visa_fel(felen)

    @work(thread=True)
    def flytta_filer(self, flyttar: list[tuple[Lat, Path]], angra: bool) -> None:
        gjorda, felen = [], []
        for lat, till in flyttar:
            fran = lat.fil
            try:
                flytta(fran, till)
                gjorda.append((fran, lat))
                lat.fil = till
                logga(till, "mapp", [str(fran.parent)], [str(till.parent)])
            except Exception as fel:
                felen.append(f"{fran.name}: {fel}")
        self.call_from_thread(self.flyttat, gjorda, felen, angra)

    def flyttat(self, gjorda: list[tuple[Path, Lat]], felen: list[str], angra: bool) -> None:
        for fran, lat in gjorda:
            self.latar.pop(str(fran), None)
            if lat.fil.is_relative_to(self.mappen):
                self.latar[str(lat.fil)] = lat
        self.latar = dict(sorted(self.latar.items(), key=lambda par: par[1].fil))
        if gjorda or angra:
            self.flyttade, self.senaste = ([] if angra else gjorda), []
        self.upptagen = False
        self.markerade.clear()
        self.rita()
        if gjorda:
            hur = "tillbakaflyttade" if angra else f"flyttade till {OSORTERAT}"
            self.notify(f"{len(gjorda)} {hur}", markup=False)
        self.visa_fel(felen)

    def action_angra(self) -> None:
        if self.upptagen or not (self.senaste or self.flyttade):
            self.notify("Det finns inget att ångra.")
            return
        self.upptagen = True
        if self.flyttade:
            self.flytta_filer([(lat, ursprunget) for ursprunget, lat in self.flyttade], angra=True)
            return
        self.skriv(self.senaste, angra=True)

    def action_avsluta(self) -> None:
        if self.upptagen and self.latar:
            self.notify("Vänta tills filerna är skrivna.", severity="warning")
            return
        self.exit()

    @work(thread=True)
    def skriv(self, andringar: list[tuple[str, Falt, list[str]]], angra: bool) -> None:
        gjorda, felen = [], []
        for nummer, (nyckel, falt, varden) in enumerate(andringar, 1):
            self.call_from_thread(self.status, f"Skriver {nummer} av {len(andringar)} …")
            lat = self.latar[nyckel]
            # Samma genre skrivs om: då försvinner ett extra genrefält (gnre) i M4A som tjänsten läser.
            if falt != GENRE and lat.varden[falt] == varden:
                continue
            try:
                fore = andra(lat.fil, falt, varden)
                gjorda.append((nyckel, falt, fore))
                lat.varden[falt] = varden
                logga(lat.fil, falt.namn, fore, varden)
            except Exception as fel:
                felen.append(f"{lat.fil.name}: {fel}")
        self.call_from_thread(self.skrivet, gjorda, felen, angra)

    def skrivet(self, gjorda: list, felen: list[str], angra: bool) -> None:
        if gjorda or angra:
            self.senaste, self.flyttade = ([] if angra else gjorda), []
        self.upptagen = False
        self.markerade.clear()
        self.rita()
        self.notify(f"{len(gjorda)} {'återställda' if angra else 'ändrade'}", markup=False)
        self.visa_fel(felen)

    def visa_fel(self, felen: list[str]) -> None:
        if felen:
            self.notify("\n".join(felen[:5]), title=f"{len(felen)} fel", severity="error",
                        timeout=20, markup=False)


def main() -> None:
    tolk = argparse.ArgumentParser(description="Redigera genre, titel och artist i lokala ljudfiler.")
    tolk.add_argument("mapp", type=Path, help="mappen med låtarna, undermappar är med")
    tolk.add_argument("--sorterat", type=Path, help="mappen som genrerna i valet hämtas från, "
                      "annars hittas Sorterat automatiskt")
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
