"""Måtten i arbetsflödena: kommentaren på PR:en och historiken efter merge (beslut R8).

Projektets kontroller räknar måtten med PR:ens kod, men utan skrivrätt. Kommentaren skrivs i
ett eget jobb som bara läser artefakten och kör `scripts/matt.py` från `main`, så att ingen kod
från PR:en körs med rätten att skriva på PR:er (beslut R7 punkt 5).

Proven läser stegen som YAML och delar varje `run` i kommandon, så att en kommentar eller en
utskrift som nämner ett kommando inte räknas som att det körs (R9 punkt 12).
"""

from __future__ import annotations

import re
import shlex
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

ROT = Path(__file__).resolve().parents[2]
# Tecknen som skiljer två kommandon åt på en rad. En omdirigering hör till kommandot.
MELLAN_KOMMANDON = re.compile(r"[;&|()]+")
NY_RAD = "\n"


def _arbetsflodet(namn: str) -> dict[str, Any]:
    flodet: dict[str, Any] = yaml.safe_load((ROT / ".github/workflows" / namn).read_text("utf-8"))
    return flodet


def _jobbet(flodet: str, namn: str) -> dict[str, Any]:
    jobbet: dict[str, Any] = _arbetsflodet(flodet)["jobs"][namn]
    return jobbet


@dataclass(frozen=True)
class Kommando:
    """Ett kommando: stegets nummer, det som skiljer det från kommandot före, och orden."""

    steget: int
    efter: str
    orden: tuple[str, ...]


def _raderna(skriptet: str) -> list[str]:
    """Skriptets rader, där en rad som slutar med ett omvänt snedstreck fortsätter på nästa."""
    return skriptet.replace("\\\n", " ").splitlines()


def _orden(raden: str) -> list[str]:
    """Orden som skalet ser dem, utan citattecken och kommentarer."""
    lasaren = shlex.shlex(raden, posix=True, punctuation_chars=True)
    lasaren.whitespace_split = True
    return list(lasaren)


def _radens_kommandon(steget: int, raden: str) -> Iterator[Kommando]:
    efter, orden = NY_RAD, []
    for ordet in [*_orden(raden), ";"]:
        if not MELLAN_KOMMANDON.fullmatch(ordet):
            orden.append(ordet)
            continue
        if orden:
            yield Kommando(steget, efter, tuple(orden))
        efter, orden = ordet, []


def _kommandona(jobbet: dict[str, Any]) -> list[Kommando]:
    """Alla kommandon i jobbets steg, i den ordning de står."""
    return [
        kommandot
        for nummer, steget in enumerate(jobbet["steps"])
        for raden in _raderna(str(steget.get("run", "")))
        for kommandot in _radens_kommandon(nummer, raden)
    ]


def _platsen(kommandona: list[Kommando], *borjan: str) -> int:
    """Platsen för det enda kommandot som börjar med orden."""
    platserna = [n for n, k in enumerate(kommandona) if k.orden[: len(borjan)] == borjan]
    assert len(platserna) == 1, f"{' '.join(borjan)} körs {len(platserna)} gånger"
    return platserna[0]


def _steg_med(jobbet: dict[str, Any], action: str) -> list[tuple[int, dict[str, Any]]]:
    """Stegen som använder en action, oavsett version, med stegens nummer."""
    stegen = enumerate(jobbet["steps"])
    return [(n, steg) for n, steg in stegen if steg.get("uses", "").partition("@")[0] == action]


def test_projektets_kontroller_sparar_matten_utan_skrivratt() -> None:
    jobbet = _jobbet("ci.yml", "projekt")
    rattigheterna = jobbet.get("permissions", _arbetsflodet("ci.yml")["permissions"])
    assert rattigheterna == {"contents": "read"}
    kommandona = _kommandona(jobbet)
    insamlingen = kommandona[_platsen(kommandona, "python3", "scripts/matt_insamling.py")]
    uppladdningarna = _steg_med(jobbet, "actions/upload-artifact")
    ((nummer, matten),) = [(n, s) for n, s in uppladdningarna if s["with"]["name"] == "matt"]
    assert matten["with"] == {"name": "matt", "path": "matt.json"}
    assert insamlingen.steget < nummer, "måtten laddas upp innan de har räknats"


def test_kommentaren_skrivs_med_skripten_fran_main() -> None:
    jobbet = _jobbet("ci.yml", "matt")
    assert jobbet["permissions"] == {"contents": "read", "pull-requests": "write"}
    ((nummer, utcheckningen),) = _steg_med(jobbet, "actions/checkout")
    assert utcheckningen["with"]["ref"] == "${{ github.event.pull_request.base.sha }}"
    kommandona = _kommandona(jobbet)
    assert not [kommandot for kommandot in kommandona if "make" in kommandot.orden]
    kommentaren = kommandona[_platsen(kommandona, "python3", "scripts/matt.py", "kommentar")]
    assert nummer < kommentaren.steget, "kommentaren skrivs innan main är utcheckad"


def test_kommentaren_skrivs_inte_fran_en_fork() -> None:
    villkoren = [villkor.strip() for villkor in _jobbet("ci.yml", "matt")["if"].split("&&")]
    assert "github.event.pull_request.head.repo.full_name == github.repository" in villkoren


def test_bocka_av_sparar_matten_i_historiken() -> None:
    jobbet = _jobbet("bocka-av.yml", "bocka-av")
    assert jobbet["permissions"]["actions"] == "read"
    kommandona = _kommandona(jobbet)
    hamtningen = _platsen(kommandona, "gh", "run", "download")
    assert ("--name", "matt") in zip(
        kommandona[hamtningen].orden, kommandona[hamtningen].orden[1:], strict=False
    )
    historiken = _platsen(kommandona, "python3", "scripts/matt.py", "historik")
    commiten = _platsen(kommandona, "git", "commit")
    assert hamtningen < historiken < commiten
    meddelandet = kommandona[commiten].orden[-1]
    assert meddelandet.startswith("chore(tasks): bocka av uppgifterna och spara måtten")


def test_matten_sparas_bara_nar_insamlingen_lyckades() -> None:
    """En misslyckad insamling avbryter steget, eftersom flytten är ett eget kommando efter den."""
    kommandona = _kommandona(_jobbet("ci.yml", "projekt"))
    plats = _platsen(kommandona, "python3", "scripts/matt_insamling.py")
    insamlingen, flytten = kommandona[plats : plats + 2]
    assert insamlingen.orden[2:] == (">", "matt.tmp")
    assert flytten == Kommando(insamlingen.steget, NY_RAD, ("mv", "matt.tmp", "matt.json"))


def test_ett_trasigt_matt_stoppar_inte_avbockningen() -> None:
    kommandona = _kommandona(_jobbet("bocka-av.yml", "bocka-av"))
    varningen = kommandona[_platsen(kommandona, "python3", "scripts/matt.py", "historik") + 1]
    assert (varningen.efter, varningen.orden[0]) == ("||", "echo")
    assert varningen.orden[1].startswith("::warning::Måtten från #$PR gick inte att läsa")
