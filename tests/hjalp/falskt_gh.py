"""Ett påhittat `gh` först i PATH, utan nät, för proven av skripten som anropar GitHub.

Provet säger vad varje kommando svarar, med de första orden i kommandot som nyckel:

    gh = lagg_gh_i_path(monkeypatch, tmp_path, {"pr list": "[]"})

Ett kommando utan svar fallerar med slutkod 1, som när GitHub svarar med ett fel. Alla
kommandon antecknas och läses med `gh.anropen()`.
"""

from __future__ import annotations

import json
import os
import shlex
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import pytest

SVAREN = "svaren.json"
ANROPEN = "anropen.jsonl"


@dataclass(frozen=True)
class FalsktGh:
    katalog: Path

    def anropen(self, *borjan: str) -> list[list[str]]:
        """Kommandona som har körts, i ordning, och bara de som börjar med orden om de anges."""
        rader = (self.katalog / ANROPEN).read_text(encoding="utf-8").splitlines()
        alla = [json.loads(rad) for rad in rader]
        return [anropet for anropet in alla if anropet[: len(borjan)] == list(borjan)]


def lagg_gh_i_path(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, svaren: dict[str, str]
) -> FalsktGh:
    katalog = tmp_path / "falskt-gh"
    katalog.mkdir()
    (katalog / SVAREN).write_text(json.dumps(svaren), encoding="utf-8")
    (katalog / ANROPEN).touch()
    kommando = shlex.join([sys.executable, str(Path(__file__).resolve()), str(katalog)])
    programmet = katalog / "gh"
    programmet.write_text(f'#!/bin/sh\nexec {kommando} "$@"\n', encoding="utf-8")
    programmet.chmod(0o755)
    monkeypatch.setenv("PATH", f"{katalog}{os.pathsep}{os.environ['PATH']}")
    return FalsktGh(katalog)


def _svaret(svaren: dict[str, str], argument: list[str]) -> str:
    for nyckeln, svaret in svaren.items():
        orden = nyckeln.split()
        if argument[: len(orden)] == orden:
            return svaret
    raise SystemExit(f"det falska gh har inget svar på `{' '.join(argument)}`")


def main() -> None:
    katalog, argument = Path(sys.argv[1]), sys.argv[2:]
    with (katalog / ANROPEN).open("a", encoding="utf-8") as fil:
        fil.write(json.dumps(argument) + "\n")
    svaren = json.loads((katalog / SVAREN).read_text(encoding="utf-8"))
    sys.stdout.write(_svaret(svaren, argument))


if __name__ == "__main__":
    main()
