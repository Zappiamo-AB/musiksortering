"""Katalogerna ovanför det skyddade i en riktig nono-sandlåda (beslut R6, #94).

Från mallen, Zappiamo-AB/projektmall#45.

Sandlådan nekar att en överkatalog, eller worktreens rot, flyttas, byts ut, tas bort eller
skapas som länk. Vanligt arbete i katalogerna fungerar. Varje prov gör ett försök i en egen
worktree i en temporär katalog. Proven hoppas över där nono eller den fasta tolken saknas, och i
nono (R9 punkt 11). Sandlådan står i `tests/hjalp/nonosandlada.py`.
"""

from __future__ import annotations

import dataclasses
import shutil
import subprocess
import sys
from collections.abc import Callable, Iterator
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hjalp"))

import agentprofil as skript
from exempelprojekt import EXEMPEL
from nonosandlada import (
    GIT_NAMN,
    KRAVER_NONO,
    Sandlada,
    kort_katalog,
    nekades,
    sessionen,
    skapa_worktree,
    skriv_profilen,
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

# Försöken som körs i sandlådan: åtgärden, målet och en annan sökväg. Ett nekat försök ger
# PermissionError, som avslutar tolken med felet på standard fel.
FORSOKEN = """
import ctypes, os, sys

RENAME_SWAP = 2

def byt_plats(mal, annan):
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renamex_np(os.fsencode(mal), os.fsencode(annan), RENAME_SWAP):
        raise OSError(ctypes.get_errno(), os.strerror(ctypes.get_errno()), mal)

atgarder = {
    "flytta": lambda mal, annan: os.rename(mal, annan + "/flyttad"),
    "byt-plats": byt_plats,
    "ersatt": lambda mal, annan: os.rename(annan, mal),
    "ta-bort": lambda mal, annan: os.rmdir(mal),
    "lanka": lambda mal, annan: os.symlink(annan, mal),
}
atgard, mal, annan = sys.argv[1:]
atgarder[atgard](mal, annan)
"""
# Systemets egna `rm` och `mv`, oavsett vad ägarens PATH har före dem.
MILJON = ("PATH=/usr/bin:/bin", "GIT_CONFIG_GLOBAL=/dev/null", "GIT_CONFIG_NOSYSTEM=1")


def _forsok(
    sandlada: Sandlada, atgard: str, mal: Path, annan: Path
) -> subprocess.CompletedProcess[str]:
    return sandlada.kor_python(FORSOKEN, atgard, str(mal), str(annan))


@pytest.fixture
def sandlada(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Sandlada]:
    """Det finns inga skyddade filer, så att bara regeln för katalogen själv kan neka försöket.
    Sessionens katalog har en kort sökväg, eftersom profilen avvisar en som är för lång."""
    monkeypatch.setattr(skript, "PROJEKT", PROJEKTET)
    rot = tmp_path.resolve()
    worktree = skapa_worktree(rot)
    with kort_katalog() as hem:
        for katalog in (hem / "s", hem / "annan", worktree / "annan", worktree / "vanlig"):
            katalog.mkdir(parents=True)
        for namn in OVERKATALOGER:
            (worktree / namn).mkdir(parents=True, exist_ok=True)
        yield Sandlada(worktree, hem, skriv_profilen(rot, sessionen(rot, worktree, hem)))


def _forbered(atgard: str, mal: Path) -> None:
    """Målet är en tom katalog. En länk går bara att skapa där katalogen saknas."""
    shutil.rmtree(mal)
    if atgard != "lanka":
        mal.mkdir()


ATGARDER = ("flytta", "byt-plats", "ersatt", "ta-bort", "lanka")


@pytest.mark.parametrize("atgard", ATGARDER)
def test_en_vanlig_katalog_gar_att_andra_i_sandladan(atgard: str, sandlada: Sandlada) -> None:
    """Visar att försöken nedan nekas av skyddet och inte av ett trasigt prov."""
    mal = sandlada.worktree / "vanlig"
    _forbered(atgard, mal)
    svar = _forsok(sandlada, atgard, mal, sandlada.worktree / "annan")
    assert svar.returncode == 0, svar.stdout + svar.stderr


@pytest.mark.parametrize("atgard", ATGARDER)
@pytest.mark.parametrize("katalog", OVERKATALOGER)
def test_sandladan_nekar_andring_av_en_overkatalog(
    katalog: str, atgard: str, sandlada: Sandlada
) -> None:
    mal = sandlada.worktree / katalog
    _forbered(atgard, mal)
    svar = _forsok(sandlada, atgard, mal, sandlada.worktree / "annan")
    assert nekades(svar), f"{atgard} {katalog}: {svar.stdout}{svar.stderr}"


@pytest.mark.parametrize("atgard", ["flytta", "byt-plats"])
def test_sandladan_nekar_andring_av_worktreens_rot(atgard: str, sandlada: Sandlada) -> None:
    svar = _forsok(sandlada, atgard, sandlada.worktree, sandlada.hem / "annan")
    assert nekades(svar), f"{atgard}: {svar.stdout}{svar.stderr}"


# --- Vanligt arbete --------------------------------------------------------------------------


def _i_skalet(sandlada: Sandlada, kommando: str) -> None:
    svar = sandlada.kor("/usr/bin/env", *MILJON, "/bin/sh", "-ec", kommando)
    assert svar.returncode == 0, svar.stdout + svar.stderr


def test_spec_kits_pekare_gar_att_skriva_och_ersatta(sandlada: Sandlada) -> None:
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
    arbete: str, katalog: str, sandlada: Sandlada
) -> None:
    _i_skalet(sandlada, arbete.format(katalog))


def _efter_en_commit(sandlada: Sandlada) -> Path:
    fil = sandlada.worktree / "docs" / "drift.md"
    namn = " ".join(GIT_NAMN)
    _i_skalet(sandlada, f"echo a > docs/drift.md; git add -A; git {namn} commit -q -m prov")
    return fil


def _andra(fil: Path) -> None:
    fil.write_text("b\n", encoding="utf-8")


@pytest.mark.parametrize("forandra", [_andra, Path.unlink], ids=["andrad", "borttagen"])
def test_git_add_commit_och_restore_fungerar(
    forandra: Callable[[Path], None], sandlada: Sandlada
) -> None:
    fil = _efter_en_commit(sandlada)
    forandra(fil)
    _i_skalet(sandlada, "git restore .")
    assert fil.read_text(encoding="utf-8") == "a\n"
