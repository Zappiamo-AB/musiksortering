"""TypeScript-adaptern för kravmatrisen: Vitest-testerna med märkningar (beslut R9 punkt 7).

Adaptern läser `tests/**/*.test.ts` under `--rot` som text, med bara standardbiblioteket. Ett
test är ett anrop `test(…)` eller `it(…)` (också `test.skip(…)` och liknande) som börjar en rad
och vars första argument är en sträng. Testets namn är strängen, utan omgivande `describe(…)`.
Testet hör till ett acceptansscenario när raden direkt ovanför är kommentaren
`// scenario: 001 us1_s1`. Nivån är katalogen närmast under `tests/`, eller `tests` för en fil
direkt där. Testets id är filen och namnet: `tests/unit/spara.test.ts::us1_s1: sparar en lat`.

En fil hamnar bland `fel` när en märkning inte följs av ett test på nästa rad, eller när ett märkt
test har en template-sträng med `${` som namn, eftersom namnet då inte går att läsa ur koden.
Resultatet skrivs som JSON på stdout, i formatet som `scripts/kravmatris_data.py` läser.

    python3 scripts/adaptrar/typescript_tester.py [--rot KATALOG]
"""

# Grindarna körs med `python3` först i PATH, Python 3.12 eller nyare (R9 punkt 9).
from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

MARKNINGEN = re.compile(r"^\s*//\s*scenario:\s*(\d{3})\s+(us\d+_s\d+)\s*$")
TESTET = re.compile(r"^\s*(?:test|it)(?:\.\w+)*\s*\(\s*([\"'`])")
TEMPLATE = "`"


class Olasbar(Exception):
    """Filen har en märkning som inte går att knyta till ett test med ett läsbart namn."""


@dataclass(frozen=True)
class Namnet:
    """Strängen i testets första argument och om den är en template-sträng med `${`."""

    text: str
    har_uttryck: bool


def _strangen(text: str, start: int) -> Namnet | None:
    """Strängen som börjar med citattecknet på `start`, eller None när den inte avslutas."""
    citat = text[start]
    tecken: list[str] = []
    i = start + 1
    while i < len(text) and text[i] != citat:
        if text[i] == "\\" and i + 1 < len(text):
            i += 1
        tecken.append(text[i])
        i += 1
    if i >= len(text):
        return None
    namnet = "".join(tecken)
    return Namnet(namnet, citat == TEMPLATE and "${" in text[start:i])


def _testets_namn(rader: list[str], index: int) -> Namnet | None:
    """Namnet på testet som börjar på raden, eller None när raden inte börjar ett test."""
    traff = TESTET.match(rader[index])
    if traff is None:
        return None
    resten = "\n".join(rader[index:])
    return _strangen(resten, traff.start(1))


def _markningen_ovanfor(rader: list[str], index: int) -> list[str]:
    """Märkningen `[spec, id]` på raden ovanför, eller en tom lista."""
    traff = MARKNINGEN.match(rader[index - 1]) if index > 0 else None
    return [traff.group(1), traff.group(2)] if traff else []


def _kontrollera_markningarna(rader: list[str]) -> None:
    """Varje märkning följs av ett test på nästa rad."""
    for index, rad in enumerate(rader):
        if not MARKNINGEN.match(rad):
            continue
        if index + 1 >= len(rader) or _testets_namn(rader, index + 1) is None:
            raise Olasbar


def _testerna_i_texten(text: str) -> list[tuple[str, list[list[str]]]]:
    """Testernas namn med märkningarna, i filens ordning."""
    rader = text.splitlines()
    _kontrollera_markningarna(rader)
    testerna = []
    for index in range(len(rader)):
        namnet = _testets_namn(rader, index)
        if namnet is None:
            continue
        markningen = _markningen_ovanfor(rader, index)
        if markningen and namnet.har_uttryck:
            raise Olasbar
        testerna.append((namnet.text, [markningen] if markningen else []))
    return testerna


def _nivan(delar: tuple[str, ...]) -> str:
    return delar[0] if len(delar) > 1 else "tests"


def testerna_i_filen(rot: Path, fil: Path) -> list[dict[str, Any]]:
    """Testerna i filen i formatet som kravmatrisen läser. Kastar Olasbar."""
    relativ = fil.relative_to(rot).as_posix()
    niva = _nivan(fil.relative_to(rot / "tests").parts)
    return [
        {
            "id": f"{relativ}::{namn}",
            "niva": niva,
            "namn": namn,
            "markningar": markningar,
            "bevis": [],
            "bevis_utan_strang": False,
        }
        for namn, markningar in _testerna_i_texten(fil.read_text(encoding="utf-8"))
    ]


def samla_testerna(rot: Path) -> dict[str, Any]:
    """Testerna under `<rot>/tests`, sorterade efter id, och filerna som inte gick att läsa."""
    testerna: list[dict[str, Any]] = []
    fel: list[str] = []
    for fil in sorted((rot / "tests").rglob("*.test.ts")):
        try:
            testerna += testerna_i_filen(rot, fil)
        except Olasbar:
            fel.append(fil.relative_to(rot).as_posix())
    return {"tester": sorted(testerna, key=lambda test: test["id"]), "fel": fel}


def main() -> None:
    tolk = argparse.ArgumentParser(description="Vitest-testerna med märkningar, som JSON.")
    tolk.add_argument("--rot", type=Path, default=Path.cwd(), help="projektets rot")
    args = tolk.parse_args()
    json.dump(samla_testerna(args.rot.resolve()), sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
