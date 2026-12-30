"""En tillfällig kopia av projektet, för prov som kör `make` utan att röra repot (R9 punkt 12)."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

REPOT = Path(__file__).resolve().parents[2]


def _projektets_filer(utom: tuple[str, ...]) -> list[str]:
    """Repots filer som git känner till eller inte ignorerar, utom de som börjar med `utom`."""
    filer = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    return [fil for fil in filer if not fil.startswith(utom)]


def kopiera_projektet(kopia: Path, utom: tuple[str, ...] = ()) -> None:
    """Kopierar repots filer. `utom` är början på sökvägarna som utelämnas, till exempel `src/`."""
    for fil in _projektets_filer(utom):
        # En fil som är borttagen men inte committad står kvar i git.
        if (REPOT / fil).is_file():
            (kopia / fil).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPOT / fil, kopia / fil)


def lanka_paketen(kopia: Path) -> None:
    """Länkar in repots `node_modules`, så att inga paket hämtas under provet."""
    paketen = REPOT / "node_modules"
    assert paketen.is_dir(), "node_modules saknas: kör make install"
    (kopia / "node_modules").symlink_to(paketen, target_is_directory=True)
