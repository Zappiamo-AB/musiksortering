"""TypeScript-adaptern för arkitekturgrinden: beroendena mellan kontexterna (beslut R8 punkt 8).

Kontexterna är underkatalogerna i katalogen som `--kontexter` anger, till exempel `src`, och
kompositionsroten (`src/ingangar/`) är en av dem. Adaptern kör dependency-cruiser med reglerna i
`.dependency-cruiser.cjs` och läser JSON-svaret. Ett beroende från en fil i en kontext till en
fil i en annan kontext räknas. Filer utanför kontexterna, paketen och Node:s egna moduler räknas
inte, och inte heller typimporter (`import type`), eftersom de försvinner när koden körs. Bara
standardbiblioteket behövs. Resultatet skrivs som JSON på stdout, i formatet som
`scripts/arkitekturmatt.py` läser:

    {"beroenden": {"bibliotek": ["gemensamt"], "gemensamt": [], "ingangar": ["bibliotek"]}}

Kommandot efter `--` ersätter dependency-cruiser och ska skriva samma JSON på stdout (proven
använder det). Utan kommando körs dependency-cruiser med `npx --no-install`. Kommandot körs i
`--rot` och får katalogen med kontexterna som sista argument när det är dependency-cruiser.

    python3 scripts/adaptrar/typescript_beroenden.py --kontexter src \
        [--rot KATALOG] [-- KOMMANDO ...]
"""

# Grindarna körs med `python3` först i PATH, Python 3.12 eller nyare (R9 punkt 9).
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

DEPENDENCY_CRUISER = [
    "npx",
    "--no-install",
    "depcruise",
    "--config",
    ".dependency-cruiser.cjs",
    "--output-type",
    "json",
]
# dependency-cruiser:s typer för beroenden som bara finns för typkontrollen.
TYPIMPORTER = {"type-only", "type-import"}


def kontexterna(katalog: Path) -> list[str]:
    """Underkatalogerna i katalogen, utan dolda kataloger."""
    return sorted(
        barn.name for barn in katalog.iterdir() if barn.is_dir() and not barn.name.startswith(".")
    )


def _kontexten(sokvag: str, katalog: str, kontexter: set[str]) -> str | None:
    """Kontexten som filen ligger i, eller None när filen ligger utanför kontexterna."""
    prefix = katalog.rstrip("/") + "/"
    if not sokvag.startswith(prefix):
        return None
    kontext, _, resten = sokvag[len(prefix) :].partition("/")
    return kontext if resten and kontext in kontexter else None


def _ar_typimport(beroende: dict[str, Any]) -> bool:
    return bool(TYPIMPORTER & set(beroende.get("dependencyTypes", [])))


def _modulens_kontexter(modul: dict[str, Any], katalog: str, kontexter: set[str]) -> set[str]:
    """Kontexterna som modulen importerar när koden körs."""
    return {
        kontext
        for beroende in modul.get("dependencies", [])
        if not _ar_typimport(beroende)
        and (kontext := _kontexten(beroende.get("resolved", ""), katalog, kontexter)) is not None
    }


def beroendena(data: dict[str, Any], katalog: str, kontexter: list[str]) -> dict[str, list[str]]:
    """Per kontext: de andra kontexterna som den importerar, sorterade."""
    kanda = set(kontexter)
    anvanda: dict[str, set[str]] = {kontext: set() for kontext in kontexter}
    for modul in data.get("modules", []):
        kalla = _kontexten(modul.get("source", ""), katalog, kanda)
        if kalla is not None:
            anvanda[kalla] |= _modulens_kontexter(modul, katalog, kanda)
    return {kontext: sorted(andra - {kontext}) for kontext, andra in anvanda.items()}


def kor_dependency_cruiser(kommando: list[str], rot: Path) -> dict[str, Any]:
    """Kör kommandot i roten och läser JSON-svaret. Stannar när kommandot misslyckas."""
    try:
        resultat = subprocess.run(kommando, cwd=rot, capture_output=True, text=True, check=False)
    except OSError as fel:
        raise SystemExit(f"{' '.join(kommando)} gick inte att starta: {fel}") from fel
    if resultat.returncode != 0:
        raise SystemExit(
            f"{' '.join(kommando)} misslyckades:\n{resultat.stdout}{resultat.stderr}"
        )
    try:
        data: dict[str, Any] = json.loads(resultat.stdout)
    except ValueError as fel:
        raise SystemExit(f"{' '.join(kommando)} skrev inte JSON: {fel}") from fel
    return data


def _argumenten(argv: list[str]) -> tuple[argparse.Namespace, list[str]]:
    """Adapterns flaggor, och kommandot efter `--` som ersätter dependency-cruiser."""
    slut = argv.index("--") if "--" in argv else len(argv)
    egna, kommando = argv[:slut], argv[slut + 1 :]
    tolk = argparse.ArgumentParser(description="Beroendena mellan kontexterna i TypeScript.")
    tolk.add_argument("--rot", type=Path, default=Path.cwd(), help="projektets rot")
    tolk.add_argument("--kontexter", required=True, help="katalogen med kontexterna")
    return tolk.parse_args(egna), kommando


def main() -> None:
    args, kommando = _argumenten(sys.argv[1:])
    katalog = args.rot / args.kontexter
    resultat: dict[str, list[str]] = {}
    if katalog.is_dir():
        data = kor_dependency_cruiser(kommando or [*DEPENDENCY_CRUISER, args.kontexter], args.rot)
        resultat = beroendena(data, args.kontexter, kontexterna(katalog))
    json.dump({"beroenden": resultat}, sys.stdout, indent=2, ensure_ascii=False)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
