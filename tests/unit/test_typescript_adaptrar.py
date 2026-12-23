"""TypeScript-adaptern till arkitekturgrinden: beroendena mellan kontexterna ur
dependency-cruiser (T007, R8 punkt 2 och 8, docs/grindar.md avsnittet *Formaten*).

Proven kör adaptern utan dependency-cruiser. Kommandot efter `--` ersätter dependency-cruiser:
adaptern kör det i `--rot` och läser JSON från dess stdout. Utan kommando kör adaptern
dependency-cruiser med `npx --no-install`.

    python3 scripts/adaptrar/typescript_beroenden.py --rot KATALOG --kontexter src [-- KOMMANDO ...]
"""

from __future__ import annotations

import json
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from grindprojekt import (
    ADAPTRARNA,
    adapter_som_misslyckas,
    adapter_som_skriver,
    kor_adapter,
    skriv,
)

ADAPTERN = "typescript_beroenden.py"


def _beroende(till: str, *typer: str) -> dict[str, Any]:
    """Ett beroende som dependency-cruiser beskriver det i `modules[].dependencies[]`."""
    return {
        "module": till,
        "resolved": till,
        "dependencyTypes": list(typer or ("local", "import")),
        "coreModule": typer == ("core",),
        "couldNotResolve": False,
        "followable": typer != ("core",),
        "dynamic": False,
    }


def _modul(kalla: str, *beroenden: dict[str, Any]) -> dict[str, Any]:
    return {"source": kalla, "dependencies": list(beroenden), "valid": True}


TYPIMPORT = ("local", "import", "type-only")

# Påhittat svar från `depcruise --output-type json`.
DEPENDENCY_CRUISER = {
    "modules": [
        _modul(
            "src/bibliotek/doman/spar.ts",
            _beroende("src/gemensamt/index.ts"),
            _beroende("src/bibliotek/tillampning/lager.ts"),
            _beroende("src/spellistor/index.ts", *TYPIMPORT),
            _beroende("node_modules/zod/index.js", "npm"),
            _beroende("node:path", "core"),
        ),
        _modul("src/bibliotek/tillampning/lager.ts", _beroende("src/bibliotek/doman/spar.ts")),
        _modul(
            "src/bibliotek/adaptrar/fillager.ts", _beroende("src/bibliotek/tillampning/lager.ts")
        ),
        _modul("src/bibliotek/index.ts", _beroende("src/bibliotek/tillampning/lager.ts")),
        _modul(
            "src/spellistor/tillampning/skapa.ts",
            _beroende("src/bibliotek/index.ts"),
            _beroende("src/gemensamt/index.ts", *TYPIMPORT),
        ),
        _modul("src/spellistor/index.ts", _beroende("src/spellistor/tillampning/skapa.ts")),
        _modul("src/gemensamt/index.ts"),
        _modul(
            "src/ingangar/main.ts",
            _beroende("src/bibliotek/adaptrar/fillager.ts"),
            _beroende("src/spellistor/index.ts"),
        ),
        _modul("src/start.ts", _beroende("src/gemensamt/index.ts")),
        _modul("tests/unit/spar.test.ts", _beroende("src/ingangar/main.ts")),
        _modul("node_modules/zod/index.js"),
        _modul("node:path"),
    ],
    "summary": {"violations": [], "error": 0, "warn": 0, "info": 0},
}


def _filerna(rot: Path) -> None:
    """Filerna som svaret nämner, så att adaptern också kan läsa katalogerna."""
    for modul in DEPENDENCY_CRUISER["modules"]:
        kalla = modul["source"]
        if kalla.startswith(("src/", "tests/")):
            skriv(rot, kalla, "export {};\n")


def _kor(rot: Path, kommando: list[str]) -> subprocess.CompletedProcess[str]:
    assert (ADAPTRARNA / ADAPTERN).is_file(), f"{ADAPTERN} saknas (T010)"
    return kor_adapter(ADAPTERN, "--rot", str(rot), "--kontexter", "src", "--", *kommando)


def test_beroendena_mellan_kontexterna_med_kompositionsroten(tmp_path: Path) -> None:
    _filerna(tmp_path)
    resultat = _kor(tmp_path, adapter_som_skriver(tmp_path, "depcruise", DEPENDENCY_CRUISER))
    assert resultat.returncode == 0, resultat.stderr
    assert json.loads(resultat.stdout) == {
        "beroenden": {
            "bibliotek": ["gemensamt"],
            "gemensamt": [],
            "ingangar": ["bibliotek", "spellistor"],
            "spellistor": ["bibliotek"],
        }
    }


def test_beroendena_ar_tomma_nar_katalogen_med_kontexterna_saknas(tmp_path: Path) -> None:
    resultat = _kor(tmp_path, adapter_som_skriver(tmp_path, "depcruise", DEPENDENCY_CRUISER))
    assert resultat.returncode == 0, resultat.stderr
    assert json.loads(resultat.stdout) == {"beroenden": {}}


def _kommando_som_saknas(rot: Path, namn: str) -> list[str]:
    """Ett kommando som inte går att starta: filen finns inte."""
    return [str(rot / "adaptrar" / f"{namn}-finns-inte")]


def _kommando_som_inte_skriver_json(rot: Path, namn: str) -> list[str]:
    skript = skriv(rot, f"adaptrar/{namn}.py", "print('inte json')\n")
    return [sys.executable, str(skript)]


@pytest.mark.parametrize(
    "kommandot",
    [
        pytest.param(adapter_som_misslyckas, id="dependency-cruiser misslyckas"),
        pytest.param(_kommando_som_saknas, id="kommandot gar inte att starta"),
        pytest.param(_kommando_som_inte_skriver_json, id="svaret ar inte JSON"),
    ],
)
def test_adaptern_stannar_nar_dependency_cruiser_misslyckas(
    tmp_path: Path, kommandot: Callable[[Path, str], list[str]]
) -> None:
    _filerna(tmp_path)
    resultat = _kor(tmp_path, kommandot(tmp_path, "depcruise"))
    assert resultat.returncode != 0
    assert resultat.stdout == ""
