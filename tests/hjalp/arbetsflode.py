"""Kör jobben i ett arbetsflöde lokalt med påhittade verktyg, utan nät.

Stegens skript körs med bash som i GitHub, i en egen arbetsyta per jobb, med de påhittade
verktygen i `falskt_verktyg.py` först i PATH. Av actions härmas de som driftsättningen behöver:
utcheckningen, artefakterna, inloggningen i Google och `docker/login-action`. Övriga gör inget.

Uttrycken i `${{ }}` får läsa `secrets`, `steps`, `needs`, `env`, `github` och `runner`. En
hemlighet eller utdata som saknas blir en tom sträng, som i GitHub. Ett villkor i `if` får vara
`always()`, `success()`, `!cancelled()` eller en jämförelse med en text (`==` eller `!=`).
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from functools import cache
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

VERKTYGEN = Path(__file__).resolve().parent / "falskt_verktyg.py"
UTTRYCKET = re.compile(r"\$\{\{\s*(.*?)\s*\}\}")
KALLORNA = {"secrets", "steps", "needs", "env", "github", "runner"}
JAMFORELSEN = re.compile(r"^(\S+)\s*(==|!=)\s*'([^']*)'$")
ALLTID = {"", "always()", "success()", "!cancelled()"}
STEGETS_GRANS = 30  # sekunder
# registerfel: texten när registret fallerar "fore" eller "efter" en uppladdning, eller vid "flytt".
TOMT = {"byggen": 0, "registret": {}, "uppladdade": [], "tofu": [], "registerfel": {}}
# Det som finns lokalt i en körare och försvinner med den.
KORARENS = {"lokala": {}, "digester": {}, "inloggad": False}

Steg = dict[str, Any]
Varden = dict[str, str]


class RottSteg(AssertionError):
    """Ett skript i ett steg avslutades med en annan slutkod än 0."""


@dataclass
class Jobbet:
    """Ett jobb som körs: arbetsytan och värdena som uttrycken läser, med hela namnet som nyckel."""

    namn: str
    arbetsytan: Path
    varden: Varden = field(default_factory=dict)

    def las(self, namnet: str) -> str:
        assert namnet.split(".")[0] in KALLORNA, f"{self.namn}: provet kan inte läsa {namnet}"
        return self.varden.get(namnet, "")

    def fyll_i(self, text: Any) -> str:
        text = str(text).lower() if isinstance(text, bool) else str(text)
        return UTTRYCKET.sub(lambda traff: self.las(traff[1]), text)

    def ska_koras(self, steget: Steg) -> bool:
        villkoret = UTTRYCKET.sub(r"\1", str(steget.get("if", ""))).strip()
        if villkoret in ALLTID:
            return True
        delarna = JAMFORELSEN.match(villkoret)
        assert delarna, f"{self.namn}: provet kan inte tolka if: {villkoret}"
        return (self.las(delarna[1]) == delarna[3]) == (delarna[2] == "==")

    def env(self) -> Varden:
        return {n.removeprefix("env."): v for n, v in self.varden.items() if n.startswith("env.")}


def _las_raderna(fil: Path) -> Varden:
    """Raderna `namn=värde` i en fil som GITHUB_OUTPUT eller GITHUB_ENV."""
    raderna = fil.read_text(encoding="utf-8").splitlines() if fil.is_file() else []
    return {rad.partition("=")[0]: rad.partition("=")[2] for rad in raderna if rad}


def _kopiera(kallan: Path, malet: Path) -> None:
    malet.parent.mkdir(parents=True, exist_ok=True)
    if kallan.is_dir():
        shutil.copytree(kallan, malet, dirs_exist_ok=True)
    else:
        shutil.copy(kallan, malet)


@cache
def _verktygskatalogen() -> TemporaryDirectory[str]:
    """Katalogen med de påhittade verktygen, gemensam för alla prov i processen.

    macOS granskar varje ny körbar fil första gången den körs, så nya skript per prov är långsamma.
    Provets eget tillstånd ges därför i miljövariabeln FALSKT_TILLSTAND. Katalogen tas bort när
    processen avslutas.
    """
    katalogen = TemporaryDirectory(prefix="falska-verktyg-")
    falskt = f'"{sys.executable}" "{VERKTYGEN}" "$FALSKT_TILLSTAND"'
    kommandona = {namn: f"{falskt} {namn}" for namn in ("docker", "gcloud", "tofu")}
    # curl får aldrig nå nätet. python3 är samma version som kör provet (R9 punkt 9).
    kommandona |= {"curl": "false", "python3": f'"{sys.executable}"'}
    for namn, kommandot in kommandona.items():
        fil = Path(katalogen.name) / namn
        fil.write_text(f'#!/bin/sh\nexec {kommandot} "$@"\n', encoding="utf-8")
        fil.chmod(0o755)
    return katalogen


class Arbetsflodet:
    """Arbetsflödets jobb, med ett register och artefakter som är gemensamma för jobben."""

    def __init__(self, rot: Path, repot: Path, flodet: dict[Any, Any]) -> None:
        self.rot = rot
        self.repot = repot
        self.flodet = flodet
        self.utdata: Varden = {}
        # Det som stegens skript har skrivit, på standard ut och standard error.
        self.utskrifterna: list[str] = []
        self._antalet = 0
        self._tillstandsfilen = rot / "tillstandet.json"
        self._spara_tillstandet({**TOMT, **KORARENS})

    # --- Tillståndet i de påhittade verktygen ---

    def tillstandet(self) -> dict[str, Any]:
        return json.loads(self._tillstandsfilen.read_text(encoding="utf-8"))

    def andra_tillstandet(self, **andringarna: Any) -> None:
        self._spara_tillstandet({**self.tillstandet(), **andringarna})

    def _spara_tillstandet(self, tillstandet: dict[str, Any]) -> None:
        self._tillstandsfilen.write_text(json.dumps(tillstandet), encoding="utf-8")

    # --- Jobben ---

    def kor_jobbet(self, namn: str, hemligheterna: Varden, forsok: int = 1) -> None:
        """Kör jobbets alla steg i ordning. Ett rött steg ger RottSteg."""
        jobben = self.flodet["jobs"]
        assert namn in jobben, f"driftsatt.yml saknar jobbet {namn}"
        self.andra_tillstandet(**KORARENS)
        jobbet = self._starta(namn, hemligheterna, forsok)
        for steget in jobben[namn]["steps"]:
            self._kor_steget(jobbet, steget)
        for utdata, uttrycket in jobben[namn].get("outputs", {}).items():
            self.utdata[f"needs.{namn}.outputs.{utdata}"] = jobbet.fyll_i(uttrycket)

    def _starta(self, namn: str, hemligheterna: Varden, forsok: int) -> Jobbet:
        self._antalet += 1
        arbetsytan = self.rot / f"{self._antalet}-{namn}" / "arbetsytan"
        tillfalligt = arbetsytan.parent / "temp"
        arbetsytan.mkdir(parents=True)
        tillfalligt.mkdir()
        varden = {
            **self.utdata,
            **{f"secrets.{hemligheten}": v for hemligheten, v in hemligheterna.items()},
            "github.workspace": str(arbetsytan),
            "github.sha": "0" * 40,
            "github.run_id": "123",
            "github.run_attempt": str(forsok),
            "runner.temp": str(tillfalligt),
        }
        jobbet = Jobbet(namn, arbetsytan, varden)
        for env in (self.flodet.get("env", {}), self.flodet["jobs"][namn].get("env", {})):
            jobbet.varden.update({f"env.{n}": jobbet.fyll_i(v) for n, v in env.items()})
        return jobbet

    def _kor_steget(self, jobbet: Jobbet, steget: Steg) -> None:
        if not jobbet.ska_koras(steget):
            return
        if "run" in steget:
            utdata = self._kor_skriptet(jobbet, steget)
        else:
            utdata = self._harma(jobbet, steget)
        for namn, varde in utdata.items():
            jobbet.varden[f"steps.{steget.get('id')}.outputs.{namn}"] = varde

    def _kor_skriptet(self, jobbet: Jobbet, steget: Steg) -> Varden:
        forvalen = self.flodet["jobs"][jobbet.namn].get("defaults", {}).get("run", {})
        katalogen = jobbet.fyll_i(
            steget.get("working-directory", forvalen.get("working-directory", "."))
        )
        filerna = {n: jobbet.arbetsytan.parent / n for n in ("GITHUB_OUTPUT", "GITHUB_ENV")}
        filerna["GITHUB_OUTPUT"].unlink(missing_ok=True)
        svar = subprocess.run(
            ["bash", "-eo", "pipefail", "-c", jobbet.fyll_i(steget["run"])],
            cwd=jobbet.arbetsytan / katalogen,
            env={
                "PATH": f"{_verktygskatalogen().name}:/usr/bin:/bin",
                "FALSKT_TILLSTAND": str(self._tillstandsfilen),
                "HOME": jobbet.las("runner.temp"),
                "RUNNER_TEMP": jobbet.las("runner.temp"),
                "GITHUB_WORKSPACE": str(jobbet.arbetsytan),
                "GITHUB_SHA": jobbet.las("github.sha"),
                "GITHUB_STEP_SUMMARY": os.devnull,
                **{namn: str(fil) for namn, fil in filerna.items()},
                **jobbet.env(),
                **{namn: jobbet.fyll_i(varde) for namn, varde in steget.get("env", {}).items()},
            },
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=STEGETS_GRANS,
            check=False,
        )
        self.utskrifterna.append(svar.stdout + svar.stderr)
        if svar.returncode != 0:
            raise RottSteg(f"{jobbet.namn}, {steget.get('name')}: {svar.stderr}")
        nya = _las_raderna(filerna["GITHUB_ENV"])
        jobbet.varden.update({f"env.{namn}": varde for namn, varde in nya.items()})
        return _las_raderna(filerna["GITHUB_OUTPUT"])

    # --- Actions ---

    def _harma(self, jobbet: Jobbet, steget: Steg) -> Varden:
        givna = {namn: jobbet.fyll_i(varde) for namn, varde in steget.get("with", {}).items()}
        action = steget["uses"].partition("@")[0]
        if action == "actions/checkout":
            _kopiera(self.repot, jobbet.arbetsytan)
        elif action == "actions/upload-artifact":
            self._spara_artefakten(jobbet, givna)
        elif action == "actions/download-artifact":
            self._hamta_artefakten(jobbet, givna)
        elif action == "docker/login-action":
            self.andra_tillstandet(inloggad=True)
        return {"access_token": "pahittad-token"} if action.endswith("/auth") else {}

    def _artefakten(self, givna: Varden) -> Path:
        return self.rot / "artefakter" / givna.get("name", "artifact")

    def _spara_artefakten(self, jobbet: Jobbet, givna: Varden) -> None:
        filen = jobbet.arbetsytan / givna["path"].strip()
        assert filen.exists(), f"{jobbet.namn}: artefaktens fil {givna['path']} finns inte"
        artefakten = self._artefakten(givna)
        shutil.rmtree(artefakten, ignore_errors=True)
        _kopiera(filen, artefakten if filen.is_dir() else artefakten / filen.name)

    def _hamta_artefakten(self, jobbet: Jobbet, givna: Varden) -> None:
        artefakten = self._artefakten(givna)
        assert artefakten.is_dir(), f"{jobbet.namn}: artefakten {artefakten.name} finns inte"
        _kopiera(artefakten, jobbet.arbetsytan / givna.get("path", "."))
