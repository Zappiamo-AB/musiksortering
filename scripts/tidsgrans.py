#!/usr/bin/env python3
"""Kör ett kommando med en total tidsgräns (R9 punkt 5).

    python3 scripts/tidsgrans.py <sekunder> -- <kommando> [argument ...]

macOS saknar GNU `timeout`, så Makefile sätter den totala gränsen på testkommandona med det
här skriptet. Det använder bara standardbiblioteket och kräver Python 3.12 eller nyare
(R9 punkt 9).

- Kommandot ärver stdin, stdout och stderr.
- Hinner kommandot klart inom gränsen svarar skriptet med kommandots egen slutkod.
- Överskrider kommandot gränsen avbryts hela processgruppen, också barnprocesserna, och
  skriptet svarar med slutkoden 124, som GNU `timeout`.
- Avbryts skriptet självt (Ctrl-C eller SIGTERM) avbryts processgruppen också.
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys
from types import FrameType
from typing import NoReturn

OVERSKRIDEN = 124
ANVANDNING = "Användning: python3 scripts/tidsgrans.py <sekunder> -- <kommando> [argument ...]"


def tolka(argument: list[str]) -> tuple[float, list[str]]:
    """Gränsen i sekunder och kommandot, eller SystemExit med användningen."""
    if len(argument) < 3 or argument[1] != "--":
        raise SystemExit(ANVANDNING)
    try:
        sekunder = float(argument[0])
    except ValueError:
        raise SystemExit(f"Gränsen ska vara ett tal i sekunder, inte {argument[0]!r}.") from None
    if sekunder <= 0:
        raise SystemExit("Gränsen ska vara större än 0 sekunder.")
    return sekunder, argument[2:]


def avbryt_gruppen(process: subprocess.Popen[bytes]) -> None:
    """Avbryter processen och allt den har startat i samma processgrupp."""
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    process.wait()


def avbryt_vid_signal(process: subprocess.Popen[bytes]) -> None:
    """Ctrl-C når inte kommandot, som har en egen processgrupp, så skriptet för det vidare."""

    def hanterare(signalen: int, _ram: FrameType | None) -> NoReturn:
        avbryt_gruppen(process)
        raise SystemExit(128 + signalen)

    signal.signal(signal.SIGINT, hanterare)
    signal.signal(signal.SIGTERM, hanterare)


def slutkoden(svar: int) -> int:
    """Ett kommando som dödades av en signal svarar som i skalet: 128 plus signalens nummer."""
    return 128 - svar if svar < 0 else svar


def kor(sekunder: float, kommando: list[str]) -> int:
    """Kör kommandot i en egen processgrupp och svarar med slutkoden, eller 124."""
    try:
        process = subprocess.Popen(kommando, start_new_session=True)
    except OSError as fel:
        print(f"tidsgrans: kunde inte starta {kommando[0]}: {fel}", file=sys.stderr)
        return 127
    avbryt_vid_signal(process)
    try:
        return slutkoden(process.wait(timeout=sekunder))
    except subprocess.TimeoutExpired:
        avbryt_gruppen(process)
        print(
            f"tidsgrans: {' '.join(kommando)} överskred gränsen på {sekunder:g} s och avbröts.",
            file=sys.stderr,
        )
        return OVERSKRIDEN


def main(argument: list[str]) -> int:
    sekunder, kommando = tolka(argument)
    return kor(sekunder, kommando)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
