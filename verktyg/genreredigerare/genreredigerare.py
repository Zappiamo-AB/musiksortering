#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["textual==8.2.8", "mutagen==1.48.1"]
# ///
"""Redigera genretaggen i lokala ljudfiler, en eller många åt gången.

    uv run genreredigerare.py <mapp>

Bara genretaggen ändras. Ändringen görs först i en kopia, som kontrolleras (rätt genre, alla andra
taggar lika, samma längd) innan originalet skrivs. Varje ändring loggas lokalt i
~/.local/state/genreredigerare/andringar.jsonl.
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
from mutagen.aiff import AIFF
from mutagen.id3 import ID3, TCON, TXXX, TextFrame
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
UTAN_GENRE = "(ingen genretagg)"
LOGGEN = Path.home() / ".local/state/genreredigerare/andringar.jsonl"


# --- Filerna -------------------------------------------------------------------------------------


class Taggfel(Exception):
    """Filen går inte att läsa eller ändra säkert."""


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


def las_genre(ljud) -> list[str]:
    if ljud.tags is None:
        return []
    if isinstance(ljud.tags, ID3):
        ram = ljud.tags.get("TCON")
        return [str(text) for text in ram.text] if ram else []
    return list(ljud.tags.get("\xa9gen" if isinstance(ljud, MP4) else "genre", []))


def las_text(ljud, id3: str, mp4: str, vorbis: str) -> str:
    if ljud.tags is None:
        return ""
    if isinstance(ljud.tags, ID3):
        ram = ljud.tags.get(id3)
        varden = list(ram.text) if ram else []
    else:
        varden = ljud.tags.get(mp4 if isinstance(ljud, MP4) else vorbis, [])
    return ", ".join(str(varde) for varde in varden)


KODNINGEN = re.compile(r"encoding=<Encoding\.\w+: \d+>, ")


def ar_tomt(ram) -> bool:
    """Ett textfält utan text, som försvinner när taggen skrivs. TXXX har ett eget namn och räknas."""
    return isinstance(ram, TextFrame) and not isinstance(ram, TXXX) and not any(map(str, ram.text))


def ovriga_taggar(ljud) -> Counter[tuple[str, str]]:
    """Fälten utom genren, med namn och värde. Också cue points (GEOB i ID3) och bilder.

    Textens kodning räknas inte: ID3v2.3 med UTF-8 skrivs om till UTF-16 med samma text. Tomma
    textfält räknas inte heller.
    """
    if ljud.tags is None:
        return Counter()
    if isinstance(ljud.tags, ID3):
        falten = [
            (namn, KODNINGEN.sub("", repr(ram)))
            for namn, ram in ljud.tags.items()
            if namn != "TCON" and not ar_tomt(ram)
        ]
        langd = 3 if ljud.tags.version < (2, 3, 0) else 4
        okanda = [(r[:langd].decode("latin-1"), repr(r)) for r in ljud.tags.unknown_frames]
        return Counter(falten + okanda)
    genren = "\xa9gen" if isinstance(ljud, MP4) else "genre"
    falten = [(n, repr(v)) for n, v in dict(ljud.tags).items() if n.lower() != genren]
    bilder = [("bild", repr(bild.data)) for bild in getattr(ljud, "pictures", [])]
    return Counter(falten + bilder)


def satt_genre(fil: Path, varden: list[str]) -> None:
    ljud = oppna(fil)
    if ljud.tags is None:
        ljud.add_tags()
    if isinstance(ljud.tags, ID3):
        gammal = ljud.tags.version < (2, 4, 0)
        ljud.tags.delall("TCON")
        if varden:
            ljud.tags.add(TCON(encoding=1 if gammal else 3, text=varden))
        ljud.save(v2_version=3 if gammal else 4, v23_sep=None)
        return
    nyckel = "\xa9gen" if isinstance(ljud, MP4) else "genre"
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


def andra_genre(fil: Path, varden: list[str]) -> list[str]:
    """Ändrar genren via en kontrollerad kopia. Ger genren som filen hade före."""
    with tempfile.TemporaryDirectory(prefix="genre-") as katalog:
        orord = Path(katalog) / f"orord{fil.suffix}"
        kopia = Path(katalog) / f"kopia{fil.suffix}"
        fore_stat = fil.stat()
        shutil.copyfile(fil, orord)
        shutil.copyfile(orord, kopia)
        fore = oppna(orord)
        fore_genre = las_genre(fore)
        satt_genre(kopia, varden)
        efter = oppna(kopia)
        if las_genre(efter) != varden:
            raise Taggfel("genren blev inte rätt i kopian, filen är orörd")
        taggar_fore, taggar_efter = ovriga_taggar(fore), ovriga_taggar(efter)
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
    return fore_genre


def logga(fil: Path, fore: list[str], efter: list[str]) -> None:
    LOGGEN.parent.mkdir(parents=True, exist_ok=True)
    rad = {"tid": datetime.now().astimezone().isoformat(timespec="seconds"), "fil": str(fil),
           "fore": fore, "efter": efter}
    with LOGGEN.open("a", encoding="utf8") as ut:
        ut.write(json.dumps(rad, ensure_ascii=False) + "\n")


@dataclass
class Lat:
    fil: Path
    genre: list[str] = field(default_factory=list)
    artist: str = ""
    titel: str = ""
    fel: str = ""

    @property
    def genretext(self) -> str:
        return "; ".join(self.genre).strip() or UTAN_GENRE


def las_lat(fil: Path) -> Lat:
    try:
        ljud = oppna(fil)
        return Lat(fil, las_genre(ljud), las_text(ljud, "TPE1", "\xa9ART", "artist"),
                   las_text(ljud, "TIT2", "\xa9nam", "title"))
    except Exception as fel:  # en trasig fil ska inte stoppa listan
        return Lat(fil, fel=str(fel) or type(fel).__name__)


def hitta(mappen: Path) -> list[Path]:
    return sorted(
        fil for fil in mappen.rglob("*")
        if fil.suffix.lower() in ANDELSER and not fil.name.startswith(".")
        and fil.is_file() and not fil.is_symlink()
    )


# --- Appen ---------------------------------------------------------------------------------------


class Genreval(ModalScreen[str | None]):
    """Välj en befintlig genretagg, eller skriv en ny."""

    BINDINGS = [Binding("escape", "avbryt", "Avbryt")]

    def __init__(self, genrer: Counter[str], rubrik: str) -> None:
        super().__init__()
        self.genrer, self.rubrik = genrer, rubrik
        self.val: list[str] = []

    def compose(self) -> ComposeResult:
        with Vertical(id="ruta"):
            yield Static(Text(self.rubrik))
            yield Input(placeholder="Sök, eller skriv en ny genretagg", id="nytt")
            yield OptionList(id="val")
            yield Static("↑↓ välj   Enter använd   Esc avbryt")

    def on_mount(self) -> None:
        self.fyll("")
        self.query_one("#nytt").focus()

    def fyll(self, text: str) -> None:
        text = text.strip()
        traffar = [g for g in sorted(self.genrer, key=str.lower) if text.lower() in g.lower()]
        exakt = [g for g in traffar if g == text]
        self.val = exakt + [g for g in traffar if g != text]
        rader = [Text(f"{g}  ({self.genrer[g]})") for g in self.val]
        if text and not exakt:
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


class Genreredigerare(App):
    TITLE = "Genreredigerare"
    ENABLE_COMMAND_PALETTE = False
    CSS = """
    #genrer { width: 38; border: round $primary; }
    #hoger { width: 1fr; }
    #latar { height: 1fr; }
    #status { height: 1; padding: 0 1; }
    Genreval { align: center middle; }
    #ruta { width: 64; height: 24; border: thick $primary; background: $surface; padding: 1; }
    #val { height: 1fr; }
    """
    BINDINGS = [
        Binding("space", "markera", "Markera"),
        Binding("a", "markera_alla", "Alla/inga"),
        Binding("g", "byt_genre", "Byt genre"),
        Binding("slash", "sok", "Sök"),
        Binding("u", "angra", "Ångra senaste"),
        Binding("escape", "till_listan", "Till listan", show=False),
        Binding("q", "avsluta", "Avsluta"),
    ]

    def __init__(self, mappen: Path) -> None:
        super().__init__()
        self.mappen = mappen
        self.latar: dict[str, Lat] = {}
        self.markerade: set[str] = set()
        self.vald_genre: str | None = None
        self.genreval: list[str | None] = [None]
        self.senaste: list[tuple[str, list[str]]] = []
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
        for namn, bredd in (("", 2), ("Genre", 26), ("Titel", 36), ("Artist", 28), ("Fil", 50)):
            tabellen.add_column(namn, width=bredd)
        tabellen.focus()
        self.las_in()

    def status(self, text: str) -> None:
        self.query_one("#status", Static).update(Text(text))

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

    def inlast(self, latar: list[Lat]) -> None:
        self.latar = {str(lat.fil): lat for lat in latar}
        self.upptagen = False
        self.rita()

    # Listorna

    def antal(self) -> Counter[str]:
        return Counter(lat.genretext for lat in self.latar.values() if not lat.fel)

    def synliga(self) -> list[str]:
        sokt = self.query_one("#sok", Input).value.strip().lower()
        return [
            nyckel for nyckel, lat in self.latar.items()
            if (self.vald_genre is None or (not lat.fel and lat.genretext == self.vald_genre))
            and sokt in f"{lat.genretext}\n{lat.titel}\n{lat.artist}\n{lat.fil.name}".lower()
        ]

    def rita(self) -> None:
        antal = self.antal()
        if self.vald_genre not in antal:
            self.vald_genre = None
        self.genreval = [None, *sorted(antal, key=str.lower)]
        sidan = self.query_one("#genrer", OptionList)
        sidan.clear_options()
        sidan.add_options([
            Option(Text(f"Alla  ({len(self.latar)})" if g is None else f"{g}  ({antal[g]})"))
            for g in self.genreval
        ])
        sidan.highlighted = self.genreval.index(self.vald_genre)
        self.rita_latarna()

    def rita_latarna(self) -> None:
        tabellen = self.query_one(DataTable)
        rad = tabellen.cursor_row
        tabellen.clear()
        for nyckel in self.synliga():
            lat = self.latar[nyckel]
            genren = Text(f"FEL: {lat.fel}", style="red") if lat.fel else Text(lat.genretext)
            tabellen.add_row(
                Text("●" if nyckel in self.markerade else ""), genren, Text(lat.titel),
                Text(lat.artist), Text(str(lat.fil.relative_to(self.mappen))), key=nyckel,
            )
        if tabellen.row_count:
            tabellen.move_cursor(row=min(rad, tabellen.row_count - 1))
        self.visa_antal()

    def visa_antal(self) -> None:
        self.status(f"{self.query_one(DataTable).row_count} visas   {len(self.markerade)} markerade")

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

    def action_byt_genre(self) -> None:
        if self.upptagen:
            self.notify("Vänta tills det pågående är klart.", severity="warning")
            return
        under = self.under_markoren()
        valda = [n for n in self.latar if n in self.markerade] or ([under] if under else [])
        valda = [nyckel for nyckel in valda if not self.latar[nyckel].fel]
        if not valda:
            return
        forsta = self.latar[valda[0]]
        rubrik = (f"Ny genre för {len(valda)} låtar" if len(valda) > 1
                  else f"Ny genre för {forsta.titel or forsta.fil.name} (nu {forsta.genretext})")

        def klart(genre: str | None) -> None:
            if genre:
                self.upptagen = True
                self.skriv([(nyckel, [genre]) for nyckel in valda], angra=False)

        genrer = self.antal()
        del genrer[UTAN_GENRE]
        self.push_screen(Genreval(genrer, rubrik), klart)

    def action_angra(self) -> None:
        if self.upptagen or not self.senaste:
            self.notify("Det finns inget att ångra.")
            return
        self.upptagen = True
        self.skriv(self.senaste, angra=True)

    def action_avsluta(self) -> None:
        if self.upptagen and self.latar:
            self.notify("Vänta tills filerna är skrivna.", severity="warning")
            return
        self.exit()

    @work(thread=True)
    def skriv(self, andringar: list[tuple[str, list[str]]], angra: bool) -> None:
        gjorda, felen = [], []
        for nummer, (nyckel, varden) in enumerate(andringar, 1):
            self.call_from_thread(self.status, f"Skriver {nummer} av {len(andringar)} …")
            lat = self.latar[nyckel]
            if lat.genre == varden:
                continue
            try:
                fore = andra_genre(lat.fil, varden)
                gjorda.append((nyckel, fore))
                lat.genre = varden
                logga(lat.fil, fore, varden)
            except Exception as fel:
                felen.append(f"{lat.fil.name}: {fel}")
        self.call_from_thread(self.skrivet, gjorda, felen, angra)

    def skrivet(self, gjorda: list, felen: list[str], angra: bool) -> None:
        if gjorda or angra:
            self.senaste = [] if angra else gjorda
        self.upptagen = False
        self.markerade.clear()
        self.rita()
        self.notify(f"{len(gjorda)} {'återställda' if angra else 'ändrade'}", markup=False)
        if felen:
            self.notify("\n".join(felen[:5]), title=f"{len(felen)} fel", severity="error",
                        timeout=20, markup=False)


def main() -> None:
    tolk = argparse.ArgumentParser(description="Redigera genretaggen i lokala ljudfiler.")
    tolk.add_argument("mapp", type=Path, help="mappen med låtarna, undermappar är med")
    mappen = tolk.parse_args().mapp.expanduser().resolve()
    if not mappen.is_dir():
        sys.exit(f"{mappen} är ingen mapp.")
    Genreredigerare(mappen).run()


if __name__ == "__main__":
    main()
