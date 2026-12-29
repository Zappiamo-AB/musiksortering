#!/usr/bin/env python3
"""Skriver containerns tagg: en kontrollsumma av det som containern byggs av (R24 punkt 6).

    python3 scripts/containertagg.py

`driftsatt.yml` lägger containern i registren med taggen. Samma innehåll ger samma tagg, så en
merge som inte ändrar containern laddar inte upp något och ger `No changes` i OpenTofu.

- Taggen räknas ur `Dockerfile` och allt som den kopierar ur repot: filernas sökvägar och
  innehåll, men inte deras tider. En ny `COPY` i `Dockerfile` läggs också till i `KALLORNA`, och
  `tests/unit/test_containertaggen.py` fallerar annars.
- Skriptet använder bara standardbiblioteket och läser filerna direkt, utan git.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

ROT = Path(__file__).resolve().parents[1]
KALLORNA = ("Dockerfile", "package.json", "package-lock.json", "src", "config/sortering")


def filerna(rot: Path) -> list[str]:
    """Sökvägarna från roten till källornas alla filer, i en ordning som inte beror på disken."""
    hittade: list[Path] = []
    for kallan in KALLORNA:
        hela = rot / kallan
        if not hela.exists():
            raise SystemExit(f"containertagg: {kallan} finns inte.")
        hittade += [hela] if hela.is_file() else [fil for fil in hela.rglob("*") if fil.is_file()]
    return sorted(fil.relative_to(rot).as_posix() for fil in hittade)


def taggen(rot: Path) -> str:
    """SHA-256 av en rad per fil med filens egen SHA-256 och sökväg, som 64 hextecken."""
    summan = hashlib.sha256()
    for sokvag in filerna(rot):
        innehallet = hashlib.sha256((rot / sokvag).read_bytes()).hexdigest()
        summan.update(f"{innehallet}  {sokvag}\n".encode())
    return summan.hexdigest()


if __name__ == "__main__":
    print(taggen(ROT))
