"""En riktig nono-sandlåda för proven, med profilen från `scripts/agentprofil.py`.

Proven som använder den märks med `KRAVER_NONO` och hoppas över där nono eller den fasta tolken
saknas, och i nono (`nono_i_nono.py`).
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))

import agentprofil as skript
from nono_i_nono import kors_i_nono

NONO = shutil.which("nono")
TOLKEN = skript.SESSIONENS_PYTHON[0]
KRAVER_NONO = [
    pytest.mark.skipif(sys.platform != "darwin", reason="skrivskydden bygger på Seatbelt"),
    pytest.mark.skipif(NONO is None, reason="nono är inte installerat"),
    pytest.mark.skipif(not Path(TOLKEN).exists(), reason="den fasta tolken är inte installerad"),
    pytest.mark.skipif(kors_i_nono(), reason="nono går inte att starta i nono"),
]
# Basprofilen ger läsrätt till hela /private och skrivrätt till /private/tmp och
# /private/var/folders, där `tmp_path` ligger. Ett försök som ska nekas för att rätten saknas görs
# därför här. Sökvägen är också kort nog för en socket.
UTANFOR_BASPROFILEN = "/Users/Shared"
GIT_NAMN = ("-c", "user.name=Prov", "-c", "user.email=prov@example.com")


@dataclass(frozen=True)
class Sandlada:
    worktree: Path
    hem: Path
    profil: Path

    def kor(self, *kommando: str) -> subprocess.CompletedProcess[str]:
        assert NONO is not None
        nono = (NONO, "run", "-s", "--profile", str(self.profil), "--allow-cwd", "--")
        return subprocess.run(
            (*nono, *kommando),
            cwd=self.worktree,
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )

    def kor_python(self, kod: str, *argument: str) -> subprocess.CompletedProcess[str]:
        return self.kor(TOLKEN, "-E", "-s", "-c", kod, *argument)


@contextmanager
def kort_katalog() -> Iterator[Path]:
    """En egen temporär katalog med kort sökväg, som basprofilen inte ger någon rätt till."""
    with tempfile.TemporaryDirectory(prefix="prov-", dir=UTANFOR_BASPROFILEN) as katalog:
        yield Path(katalog)


def _git(katalog: Path, *argument: str) -> None:
    miljo = {**os.environ, "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"}
    subprocess.run(
        ("git", *GIT_NAMN, *argument), cwd=katalog, env=miljo, check=True, capture_output=True
    )


def skapa_worktree(rot: Path) -> Path:
    """Ett repo med en commit, och sessionens worktree vid sidan av, som starten gör."""
    repo = rot / "repo"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "main")
    (repo / "README.md").write_text("prov\n", encoding="utf-8")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "prov")
    _git(repo, "worktree", "add", "-q", "-b", "gren", str(rot / "worktree"))
    return rot / "worktree"


def sessionen(rot: Path, worktree: Path, hem: Path) -> skript.Session:
    """Sessionen som starten beskriver den. Starten skapar `s` i `hem`, för sockets."""
    return skript.Session(
        worktree=str(worktree),
        gitdir=f"{rot}/repo/.git",
        egen_gitdata=f"{rot}/repo/.git/worktrees/worktree",
        gitconfig=f"{rot}/delat/gitconfig",
        klon=f"{rot}/regler",
        hem=str(hem),
        claude_token="op://valv/claude/credential",
        codescene_token="",
    )


def skriv_profilen(rot: Path, session: skript.Session, vardar: tuple[str, ...] = ()) -> Path:
    """Profilens filsystem och skrivskydd, utan hemligheter och med bara värdarna i nätverket."""
    hela = skript.profil(session)
    falt = ("meta", "extends", "groups", "workdir", "filesystem", "unsafe_macos_seatbelt_rules")
    inloggningarna = ("credentials", "custom_credentials")
    natverk = {n: v for n, v in hela["network"].items() if n not in inloggningarna}
    natverk["allow_domain"] = list(vardar)
    fil = rot / "profil.json"
    fil.write_text(json.dumps({**{f: hela[f] for f in falt}, "network": natverk}), "utf-8")
    return fil


def nekades(svar: subprocess.CompletedProcess[str]) -> bool:
    return svar.returncode != 0 and "PermissionError" in svar.stderr
