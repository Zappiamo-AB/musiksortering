#!/usr/bin/env python3
"""Validerar och provar rotmodulerna under `infra/` samtidigt (R9 punkt 11, R13 punkt 7).

    python3 scripts/infrakontroll.py --grans-init <sekunder> --grans-test <sekunder> [modul ...]

`make infrakontroll` kör skriptet från projektets rot med alla rotmoduler, till exempel
`infra/drift`. Det använder bara standardbiblioteket och kräver Python 3.12 eller nyare
(R9 punkt 9).

- I varje modul körs `tofu init`, `tofu validate` och `tofu test` i följd, och modulen stannar
  vid det första som fallerar. Modulerna körs samtidigt, och de andra körs ändå klart.
- `init` med `validate` har en gräns och `test` en egen, per modul. scripts/tidsgrans.py håller dem.
- Utskriften kommer samlad per modul, i den ordning modulerna står på kommandoraden.
- Slutkoden är 0 när alla moduler gick bra och annars 1.
- Avbryts skriptet (Ctrl-C eller SIGTERM) avbryts också alla `tofu` som det har startat.
  Det som modulerna har hunnit skriva visas, och slutkoden är 128 plus signalens nummer.
"""

from __future__ import annotations

import argparse
import contextlib
import os
import shlex
import signal
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from types import FrameType

TIDSGRANS = Path(__file__).resolve().with_name("tidsgrans.py")
# Sekunder mellan kontrollerna av om en modul är klar eller skriptet har avbrutits.
PAUS = 0.05


@dataclass(frozen=True)
class Granser:
    """Gränserna i sekunder för varje modul."""

    init: int
    test: int


@dataclass(frozen=True)
class Korning:
    """En modul som körs, i en egen processgrupp och med utskriften i en fil."""

    modul: str
    process: subprocess.Popen[bytes]
    utskrift: Path


def tolka(argument: list[str]) -> tuple[Granser, list[str]]:
    tolken = argparse.ArgumentParser(description="Validerar och provar rotmodulerna samtidigt.")
    tolken.add_argument("--grans-init", type=int, required=True)
    tolken.add_argument("--grans-test", type=int, required=True)
    tolken.add_argument("moduler", nargs="*")
    svar = tolken.parse_args(argument)
    return Granser(svar.grans_init, svar.grans_test), svar.moduler


def med_grans(sekunder: int, *kommando: str) -> str:
    """Skalkommandot som kör kommandot med en total tidsgräns."""
    return shlex.join([sys.executable, str(TIDSGRANS), str(sekunder), "--", *kommando])


def modulens_kommando(modul: str, granser: Granser) -> str:
    """Stegen i följd. Initieringen utan backend, så att inget läses från det driftsatta."""
    tofu = ["tofu", f"-chdir={modul}"]
    init = shlex.join([*tofu, "init", "-backend=false", "-input=false"])
    validate = shlex.join([*tofu, "validate"])
    # OpenTofu räknar provens katalog från modulen: tests/infra/<modul> i projektets rot.
    prova = [*tofu, "test", f"-test-directory=../../tests/{modul}"]
    forbered = med_grans(granser.init, "sh", "-c", f"{init} && {validate}")
    return f"{forbered} && {med_grans(granser.test, *prova)}"


def starta(modul: str, granser: Granser, utskrift: Path) -> Korning:
    """Startar modulen i en egen processgrupp, som Ctrl-C i terminalen inte når."""
    with utskrift.open("wb") as fil:
        process = subprocess.Popen(
            ["sh", "-c", modulens_kommando(modul, granser)],
            stdin=subprocess.DEVNULL,
            stdout=fil,
            stderr=subprocess.STDOUT,
            process_group=0,
        )
    return Korning(modul, process, utskrift)


def ta_emot_signaler() -> list[int]:
    """Listan som får signalerna. De avbryter inget själva, så ingen start blir halvfärdig."""
    mottagna: list[int] = []

    def hanterare(signalen: int, _ram: FrameType | None) -> None:
        mottagna.append(signalen)

    signal.signal(signal.SIGINT, hanterare)
    signal.signal(signal.SIGTERM, hanterare)
    return mottagna


def vanta(korning: Korning, mottagna: list[int]) -> None:
    """Väntar tills modulen är klar eller skriptet har avbrutits."""
    while korning.process.poll() is None and not mottagna:
        time.sleep(PAUS)


def avbryt(korningar: list[Korning]) -> None:
    """Skickar SIGTERM till tidsgrans.py i varje modul, som avbryter sin `tofu`."""
    for korning in korningar:
        if korning.process.poll() is None:
            # Gruppen kan hinna bli klar själv. macOS svarar då med PermissionError.
            with contextlib.suppress(ProcessLookupError, PermissionError):
                os.killpg(korning.process.pid, signal.SIGTERM)
            korning.process.wait()


def redovisa(korning: Korning) -> None:
    """Skriver modulens rubrik och det som modulen har skrivit."""
    print(f"== {korning.modul} ==", flush=True)
    sys.stdout.buffer.write(korning.utskrift.read_bytes())
    sys.stdout.buffer.flush()


def kor(moduler: list[str], granser: Granser, katalog: Path) -> int:
    """Kör modulerna samtidigt, med utskrifterna i katalogen, och svarar med slutkoden."""
    mottagna = ta_emot_signaler()
    korningar = [
        starta(modul, granser, katalog / str(nummer)) for nummer, modul in enumerate(moduler)
    ]
    for korning in korningar:
        vanta(korning, mottagna)
        # Efter ett avbrott är alla moduler avslutade, och varvet redovisar det de hann skriva.
        if mottagna:
            avbryt(korningar)
        redovisa(korning)
    if mottagna:
        return 128 + mottagna[0]
    fallna = [korning.modul for korning in korningar if korning.process.returncode != 0]
    if fallna:
        print(f"infrakontroll: {', '.join(fallna)} gick inte igenom.", file=sys.stderr)
    return int(bool(fallna))


def main(argument: list[str]) -> int:
    granser, moduler = tolka(argument)
    with tempfile.TemporaryDirectory() as katalog:
        return kor(moduler, granser, Path(katalog))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
