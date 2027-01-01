"""Genreredigerarens plats i repot, och ett påhittat `uv` som skriver ner sina argument (T212)."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

REPOT = Path(__file__).resolve().parents[2]
KATALOGEN = "verktyg/genreredigerare"
VERKTYGET = REPOT / KATALOGEN

FALSKT_UV = '#!/bin/sh\nprintf "%s\\n" "$@" >>"$FALSK_LOGG"\n'
# Det som ett yttre `make pythonprov` lämnar i miljön till proven det kör.
FRAN_ETT_YTTRE_MAKE = {"MAKEFLAGS", "MFLAGS", "MAKELEVEL", "MAKEOVERRIDES", "MAPP"}


def kor(
    kommandot: list[str], katalog: Path, miljon: dict[str, str], grans: int
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        kommandot,
        cwd=katalog,
        env=miljon,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=grans,
    )


def ren_miljo() -> dict[str, str]:
    """Miljön utan det som ett yttre make har satt."""
    return {namn: v for namn, v in os.environ.items() if namn not in FRAN_ETT_YTTRE_MAKE}


def med_falskt_uv(miljon: dict[str, str], katalog: Path) -> dict[str, str]:
    """Miljön med ett `uv` först i PATH som bara loggar argumenten."""
    programmet = katalog / "falskt/uv"
    programmet.parent.mkdir()
    programmet.write_text(FALSKT_UV, encoding="utf-8")
    programmet.chmod(0o755)
    return miljon | {
        "PATH": f"{programmet.parent}:{miljon['PATH']}",
        "FALSK_LOGG": str(katalog / "logg"),
    }


def uvs_argument(katalog: Path) -> list[str]:
    """Argumenten som det påhittade `uv` har fått, eller inga när det inte har startats."""
    loggen = katalog / "logg"
    return loggen.read_text(encoding="utf-8").splitlines() if loggen.exists() else []
