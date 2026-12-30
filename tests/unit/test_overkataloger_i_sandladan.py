"""Katalogerna ovanför det skyddade i en riktig nono-sandlåda (beslut R6, #94).

Från mallen, Zappiamo-AB/projektmall#45.

Sandlådan nekar att en överkatalog, eller worktreens rot, flyttas, byts ut, tas bort eller
skapas som länk. Vanligt arbete i katalogerna fungerar. Proven delar en sandlåda (R9 punkt 12):
en tolk i den gör ett försök i taget och svarar med utfallet. Före varje prov återställs
worktreen utifrån, och efter ett oväntat utfall får nästa prov en ny sandlåda. Proven hoppas
över där nono eller den fasta tolken saknas, och i nono (R9 punkt 11). Sandlådan står i
`tests/hjalp/nonosandlada.py`.
"""

from __future__ import annotations

import dataclasses
import json
import select
import subprocess
import sys
import tempfile
from collections.abc import Callable, Iterator
from contextlib import ExitStack, contextmanager
from pathlib import Path
from typing import IO

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hjalp"))

import agentprofil as skript
from exempelprojekt import EXEMPEL
from nonosandlada import (
    GIT_NAMN,
    KRAVER_NONO,
    Sandlada,
    aterstall_worktree,
    kort_katalog,
    sessionen,
    skapa_worktree,
    skriv_profilen,
    tom_katalogen,
)

pytestmark = KRAVER_NONO

# `infra` är en överkatalog bara för att en katalog under den är skyddad.
PROJEKTET = dataclasses.replace(EXEMPEL, skyddade_kataloger=("infra/stackar",))
OVERKATALOGER = (
    ".specify",
    ".specify/memory",
    "config",
    "docs",
    "docs/doman",
    "docs/matt",
    "frontend",
    "infra",
    "scripts",
)

# Tolken i sandlådan läser ett försök per rad, gör det och svarar med försöket och utfallet:
# "lyckades" eller namnet på undantaget.
FORSOKEN = """
import ctypes, json, os, subprocess, sys

RENAME_SWAP = 2

def byt_plats(mal, annan):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renamex_np(os.fsencode(mal), os.fsencode(annan), RENAME_SWAP):
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()), mal)

def kommando(*delar):
    svar = subprocess.run(delar, stdin=subprocess.DEVNULL, capture_output=True, text=True)
    if svar.returncode:
        raise RuntimeError(f"kod {svar.returncode}: {svar.stdout}{svar.stderr}")

atgarder = {
    "flytta": lambda mal, annan: os.rename(mal, annan + "/flyttad"),
    "byt-plats": byt_plats,
    "ersatt": lambda mal, annan: os.rename(annan, mal),
    "ta-bort": lambda mal, annan: os.rmdir(mal),
    "lanka": lambda mal, annan: os.symlink(annan, mal),
    "kommando": kommando,
}

def prova(atgard, *argument):
    try:
        atgarder[atgard](*argument)
    except Exception as fel:
        return type(fel).__name__, str(fel)
    return "lyckades", ""

for rad in sys.stdin:
    forsok = json.loads(rad)
    print(json.dumps([forsok, *prova(*forsok)]), flush=True)
"""
LYCKADES = "lyckades"
NEKADES = "PermissionError"
SVARSTID = 60
# Systemets egna `rm` och `mv`, oavsett vad ägarens PATH har före dem.
MILJON = ("PATH=/usr/bin:/bin", "GIT_CONFIG_GLOBAL=/dev/null", "GIT_CONFIG_NOSYSTEM=1")


@dataclasses.dataclass
class Forsokslada:
    """En sandlåda med tolken som gör försöken. `hel` är falskt efter ett oväntat utfall."""

    sandlada: Sandlada
    tolken: subprocess.Popen[str]
    felen: IO[str]
    hel: bool = True

    @property
    def worktree(self) -> Path:
        return self.sandlada.worktree

    @property
    def annan(self) -> Path:
        return self.sandlada.hem / "annan"

    def aterstall(self) -> None:
        self.hel = False
        tom_katalogen(self.annan)
        aterstall_worktree(self.worktree)
        for namn in (*OVERKATALOGER, "annan", "vanlig"):
            (self.worktree / namn).mkdir(parents=True, exist_ok=True)
        self.hel = True

    def krav(self, vantat: str, *forsok: str) -> None:
        """Gör försöket och kräver utfallet. Bara svaret på just det försöket räknas."""
        self.hel = False
        svarat, utfall, text = json.loads(self._svaret(forsok))
        assert svarat == list(forsok), f"tolken svarade på {svarat}, inte på {forsok}"
        assert utfall == vantat, f"{' '.join(forsok)}: {utfall} {text}"
        self.hel = True

    def _svaret(self, forsok: tuple[str, ...]) -> str:
        assert self.tolken.stdin is not None and self.tolken.stdout is not None
        self.tolken.stdin.write(json.dumps(forsok) + "\n")
        self.tolken.stdin.flush()
        klara, _, _ = select.select([self.tolken.stdout], [], [], SVARSTID)
        rad = self.tolken.stdout.readline() if klara else ""
        assert rad, f"inget svar på {' '.join(forsok)}: {self._felutskriften()}"
        return rad

    def _felutskriften(self) -> str:
        self.felen.seek(0)
        return self.felen.read()


@contextmanager
def _tolken(sandlada: Sandlada) -> Iterator[Forsokslada]:
    with tempfile.TemporaryFile("w+", encoding="utf-8") as felen:
        tolken = sandlada.starta_python(FORSOKEN, felen)
        try:
            yield Forsokslada(sandlada, tolken, felen)
        finally:
            _avsluta(tolken)


def _avsluta(tolken: subprocess.Popen[str]) -> None:
    """Tolken slutar när standard in stängs. En som har fastnat avbryts."""
    try:
        tolken.communicate(timeout=5)
    except subprocess.TimeoutExpired:
        tolken.kill()
        tolken.wait()


@contextmanager
def _ny_sandlada(rot: Path) -> Iterator[Forsokslada]:
    """Det finns inga skyddade filer, så att bara regeln för katalogen själv kan neka försöket.
    Sessionens katalog har en kort sökväg, eftersom profilen avvisar en som är för lång."""
    worktree = skapa_worktree(rot)
    with kort_katalog() as hem, pytest.MonkeyPatch.context() as patch:
        patch.setattr(skript, "PROJEKT", PROJEKTET)
        for namn in ("s", "annan"):
            (hem / namn).mkdir()
        profilen = skriv_profilen(rot, sessionen(rot, worktree, hem))
        with _tolken(Sandlada(worktree, hem, profilen)) as ladan:
            yield ladan


class Sandlador:
    """Den delade sandlådan, som byts mot en ny när den inte är hel."""

    def __init__(self, ny_rot: Callable[[], Path]) -> None:
        self._ny_rot = ny_rot
        self._oppen = ExitStack()
        self._ladan: Forsokslada | None = None

    def hel(self) -> Forsokslada:
        if self._ladan is None or not self._ladan.hel:
            self.stang()
            self._ladan = self._oppen.enter_context(_ny_sandlada(self._ny_rot()))
        return self._ladan

    def stang(self) -> None:
        self._ladan = None
        self._oppen.close()


@pytest.fixture(scope="module")
def sandlador(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Sandlador]:
    alla = Sandlador(lambda: tmp_path_factory.mktemp("sandlada").resolve())
    yield alla
    alla.stang()


@pytest.fixture
def sandlada(sandlador: Sandlador) -> Forsokslada:
    ladan = sandlador.hel()
    ladan.aterstall()
    return ladan


def _forbered(atgard: str, mal: Path) -> None:
    """Målet är en tom katalog. En länk går bara att skapa där katalogen saknas."""
    tom_katalogen(mal)
    if atgard == "lanka":
        mal.rmdir()


ATGARDER = ("flytta", "byt-plats", "ersatt", "ta-bort", "lanka")


@pytest.mark.parametrize("atgard", ATGARDER)
def test_en_vanlig_katalog_gar_att_andra_i_sandladan(atgard: str, sandlada: Forsokslada) -> None:
    """Visar att försöken nedan nekas av skyddet och inte av ett trasigt prov."""
    mal = sandlada.worktree / "vanlig"
    _forbered(atgard, mal)
    sandlada.krav(LYCKADES, atgard, str(mal), str(sandlada.worktree / "annan"))


@pytest.mark.parametrize("atgard", ATGARDER)
@pytest.mark.parametrize("katalog", OVERKATALOGER)
def test_sandladan_nekar_andring_av_en_overkatalog(
    katalog: str, atgard: str, sandlada: Forsokslada
) -> None:
    mal = sandlada.worktree / katalog
    _forbered(atgard, mal)
    sandlada.krav(NEKADES, atgard, str(mal), str(sandlada.worktree / "annan"))


@pytest.mark.parametrize("atgard", ["flytta", "byt-plats"])
def test_sandladan_nekar_andring_av_worktreens_rot(atgard: str, sandlada: Forsokslada) -> None:
    sandlada.krav(NEKADES, atgard, str(sandlada.worktree), str(sandlada.annan))


# --- Vanligt arbete --------------------------------------------------------------------------


def _i_skalet(sandlada: Forsokslada, kommando: str) -> None:
    sandlada.krav(LYCKADES, "kommando", "/usr/bin/env", *MILJON, "/bin/sh", "-ec", kommando)


def test_spec_kits_pekare_gar_att_skriva_och_ersatta(sandlada: Forsokslada) -> None:
    pekaren = sandlada.worktree / ".specify" / "feature.json"
    _i_skalet(sandlada, "echo gammal > .specify/feature.json")
    _i_skalet(sandlada, "echo ny > .specify/f.tmp; mv .specify/f.tmp .specify/feature.json")
    assert pekaren.read_text(encoding="utf-8") == "ny\n"


@pytest.mark.parametrize("katalog", ["scripts", "config", "docs"])
@pytest.mark.parametrize(
    "arbete",
    [
        "echo a > {0}/a.txt; echo b >> {0}/a.txt",
        "echo a > {0}/a.txt; mv {0}/a.txt {0}/b.txt",
        "echo a > {0}/a.txt; mv {0}/a.txt annan/",
        "echo a > annan/a.txt; mv annan/a.txt {0}/",
        "echo a > {0}/a.txt; rm {0}/a.txt",
        "mkdir {0}/nytt; echo a > {0}/nytt/a.txt; rm -r {0}/nytt",
    ],
    ids=["andra", "byt-namn", "flytta-ut", "flytta-in", "ta-bort", "ny-katalog"],
)
def test_oskyddade_filer_i_en_overkatalog_gar_att_arbeta_med(
    arbete: str, katalog: str, sandlada: Forsokslada
) -> None:
    _i_skalet(sandlada, arbete.format(katalog))


def _efter_en_commit(sandlada: Forsokslada) -> Path:
    fil = sandlada.worktree / "docs" / "drift.md"
    namn = " ".join(GIT_NAMN)
    _i_skalet(sandlada, f"echo a > docs/drift.md; git add -A; git {namn} commit -q -m prov")
    return fil


def _andra(fil: Path) -> None:
    fil.write_text("b\n", encoding="utf-8")


@pytest.mark.parametrize("forandra", [_andra, Path.unlink], ids=["andrad", "borttagen"])
def test_git_add_commit_och_restore_fungerar(
    forandra: Callable[[Path], None], sandlada: Forsokslada
) -> None:
    fil = _efter_en_commit(sandlada)
    forandra(fil)
    _i_skalet(sandlada, "git restore .")
    assert fil.read_text(encoding="utf-8") == "a\n"
