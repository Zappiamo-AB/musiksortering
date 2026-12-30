"""Ett tillfälligt projekt för proven av `make infrakontroll`, med en påhittad `tofu`.

Projektet har repots `Makefile` och `scripts/`, och rotmoduler under `infra/` med prov under
`tests/infra/`. `tofu` i PATH är `tests/hjalp/falsk_tofu.py`, och `HOME` är en tillfällig katalog,
så att inget hämtas och inget skrivs i repot eller i den riktiga cachen.
"""

from __future__ import annotations

import json
import shlex
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from grindprojekt import las_json, skriv, skriv_json

REPOT = Path(__file__).resolve().parents[2]
FALSK_TOFU = REPOT / "tests/hjalp/falsk_tofu.py"
# Sekunder. Längre än den falska tofus väntan, så att ett prov fallerar i stället för att hänga.
MALETS_GRANS = 150
STEGEN = ("init", "validate", "test")
PLANEN: dict[str, Any] = {
    "version": "OpenTofu v1.13.13",
    "vantar": {},
    "sover": {},
    "hanger": "",
    "fallerar": "",
}


@dataclass(frozen=True)
class Infraprojekt:
    """Projektets rot, och katalogen ovanför med planen, anropen, händelserna och hemkatalogen."""

    bas: Path

    @property
    def rot(self) -> Path:
        return self.bas / "projekt"

    @property
    def hem(self) -> Path:
        return self.bas / "hem"

    def planera(self, **delar: Any) -> None:
        """Vad den falska tofu ska göra. Det som inte nämns går bra direkt."""
        katalogerna = {namn: str(self.bas / namn) for namn in ("anropen", "handelserna")}
        skriv_json(self.bas, "planen.json", {**PLANEN, **katalogerna, **delar})

    def make(self, *argument: str, **miljo: str) -> subprocess.CompletedProcess[str]:
        """Kör `make infrakontroll` med stdout och stderr i samma utskrift, som i en terminal."""
        return subprocess.run(
            ["make", "infrakontroll", *argument],
            cwd=self.rot,
            env={"PATH": f"{self.bas / 'bin'}:/usr/bin:/bin", "HOME": str(self.hem), **miljo},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            check=False,
            timeout=MALETS_GRANS,
        )

    def anropen(self) -> list[dict[str, Any]]:
        """Den falska tofus anrop, i ordningen de började."""
        filerna = sorted((self.bas / "anropen").iterdir())
        return [json.loads(fil.read_text(encoding="utf-8")) for fil in filerna]

    def i_modulerna(self, *kommandon: str) -> list[dict[str, Any]]:
        """Anropen av kommandona, eller av alla steg i en rotmodul."""
        sokta = kommandon or STEGEN
        return [anropet for anropet in self.anropen() if anropet["kommando"] in sokta]

    def klara(self) -> set[str]:
        """Stegen som blev klara, till exempel `beta init`."""
        filerna = (self.bas / "handelserna").glob("* klart")
        return {fil.name.removesuffix(" klart") for fil in filerna}

    def providerns_pid(self) -> int:
        return int(las_json(self.bas, "handelserna/providern"))


def _program(bas: Path, namn: str, *kommando: str) -> None:
    skriv(bas, f"bin/{namn}", f'#!/bin/sh\nexec {shlex.join(kommando)} "$@"\n').chmod(0o755)


def tomt_projekt(bas: Path) -> Infraprojekt:
    """Repots `Makefile` och skript och den falska tofu, men inga rotmoduler."""
    projektet = Infraprojekt(bas)
    for namn in ("projekt", "hem", "anropen", "handelserna"):
        (bas / namn).mkdir()
    shutil.copy2(REPOT / "Makefile", projektet.rot / "Makefile")
    shutil.copytree(
        REPOT / "scripts", projektet.rot / "scripts", ignore=shutil.ignore_patterns("__pycache__")
    )
    _program(bas, "python3", sys.executable)
    _program(bas, "tofu", sys.executable, str(FALSK_TOFU), str(bas / "planen.json"))
    projektet.planera()
    return projektet


def projekt_med_moduler(bas: Path, moduler: tuple[str, ...]) -> Infraprojekt:
    """Ett projekt med påhittade rotmoduler, som har ett prov var."""
    projektet = tomt_projekt(bas)
    for modul in moduler:
        skriv(projektet.rot, f"infra/{modul}/main.tf", "locals {}\n")
        skriv(projektet.rot, f"tests/infra/{modul}/{modul}.tftest.hcl", 'run "tomt" {}\n')
    return projektet
