"""Påhittad `tofu` för proven av `make infrakontroll`, utan nät och utan providers.

    python3 falsk_tofu.py <planen.json> [argument ...]

`tests/unit/infraprojekt.py` skriver planen och lägger verktyget först i PATH. Ett steg heter
`<modul> <kommando>`, till exempel `beta init`, och modulen är katalogen i `-chdir`. Verktyget

- antecknar varje anrop som en fil i planens katalog `anropen`,
- skriver en rad på stdout och en på stderr för varje steg i en modul,
- lägger filerna `<steg> borjat` och `<steg> klart` i planens katalog `handelserna`,
- väntar på händelserna i `vantar` innan steget blir klart, och fallerar om de inte kommer inom
  `VANTETID`,
- sover i `sover`, hänger i `hanger` med en barnprocess som en provider, och fallerar i `fallerar`.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

# Sekunder. Tar bara slut när händelsen aldrig kommer, alltså när modulerna inte körs samtidigt.
VANTETID = 30
# Sekunder. Längre än gränserna i proven, men ändligt, så att ingen process blir kvar.
HANGER = 45
UTANFOR_MODULERNA = ("version", "fmt")

Plan = dict[str, Any]


def _flaggan(argument: list[str], namn: str) -> str:
    traffar = [ordet for ordet in argument if ordet.startswith(f"{namn}=")]
    return traffar[0].partition("=")[2] if traffar else ""


def _provens_katalog(argument: list[str], modulen: Path) -> str:
    """Katalogen i `-test-directory`, som OpenTofu räknar från modulen."""
    katalogen = _flaggan(argument, "-test-directory")
    return str((modulen / katalogen).resolve()) if katalogen else ""


def _anteckna(plan: Plan, argument: list[str], kommandot: str, modulen: Path) -> None:
    cachen = os.environ.get("TF_PLUGIN_CACHE_DIR", "")
    anropet = {
        "kommando": kommandot,
        "modul": modulen.name,
        "argument": argument,
        "provens_katalog": _provens_katalog(argument, modulen),
        "cachen": cachen,
        "cachen_finns": bool(cachen) and Path(cachen).is_dir(),
    }
    fil = Path(plan["anropen"]) / f"{time.time_ns():020}-{os.getpid()}.json"
    fil.write_text(json.dumps(anropet), encoding="utf-8")


def _handelse(plan: Plan, namn: str) -> Path:
    return Path(plan["handelserna"]) / namn


def _vanta(plan: Plan, handelserna: list[str]) -> None:
    slut = time.monotonic() + VANTETID
    kvar = handelserna
    while kvar and time.monotonic() < slut:
        time.sleep(0.02)
        kvar = [namn for namn in kvar if not _handelse(plan, namn).exists()]
    if kvar:
        raise SystemExit(f"falsk tofu: väntade förgäves på {kvar}")


def _hang(plan: Plan) -> None:
    provider = subprocess.Popen(["sleep", str(HANGER)])
    _handelse(plan, "providern").write_text(str(provider.pid), encoding="utf-8")
    provider.wait()


def _kor_steget(plan: Plan, steget: str) -> int:
    print(f"falsk tofu: {steget} stdout", flush=True)
    print(f"falsk tofu: {steget} stderr", file=sys.stderr, flush=True)
    _handelse(plan, f"{steget} borjat").touch()
    _vanta(plan, plan["vantar"].get(steget, []))
    time.sleep(plan["sover"].get(steget, 0))
    if steget == plan["hanger"]:
        _hang(plan)
    _handelse(plan, f"{steget} klart").touch()
    return int(steget == plan["fallerar"])


def main(plan: Plan, argument: list[str]) -> int:
    kommandot = next(ordet for ordet in argument if not ordet.startswith("-"))
    modulen = Path(_flaggan(argument, "-chdir") or ".").resolve()
    _anteckna(plan, argument, kommandot, modulen)
    if kommandot == "version":
        print(plan["version"])
    if kommandot in UTANFOR_MODULERNA:
        return int(kommandot == plan["fallerar"])
    return _kor_steget(plan, f"{modulen.name} {kommandot}")


if __name__ == "__main__":
    sys.exit(main(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), sys.argv[2:]))
