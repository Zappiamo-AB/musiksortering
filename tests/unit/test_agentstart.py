"""Starten av en autonom session: versionen av nono, utloggningen ur 1Password och PATH utan
ägarens Claude-katalog (beslut R6).

`agent/start.sh` körs här utanför sandlådan i en temporär hemkatalog, med en klon som bara
har det starten läser (`agent/` och profilens skript), en worktree till ett litet
repo och falska `nono` och `op` först i PATH. De falska programmen skriver sina argument i en
logg, den falska `nono` också sin PATH, och `nono --version` svarar med versionen i
`FALSK_NONO_VERSION`, i samma form som nono själv (`nono 0.84.0`).
Med `AGENT_FRAN_KLONEN=1` hämtar starten inte `main`. Klonens `agent/projekt.json` är mallens,
med exempelprojektets app, och katalogerna heter efter projektets namn.

Den lägsta och den prövade versionen av nono är 0.84.0 (beslut R6): en äldre
nono stoppar starten med ett fel innan sessionen startar, och en nyare ger en varning.

Starten (`agent/start.sh` och `agent/i_sandladan.sh`) kör skripten med den fasta sökvägen
`/opt/homebrew/bin/python3.12 -E -s` och avbryter med ett fel när tolken saknas (R9 punkt 9).
Proven kör en kopia av skriptet där den sökvägen är bytt mot en falsk tolk, som skriver sina
argument i loggen och kör provets egen Python, eller mot en sökväg som inte finns. Datorn
behöver alltså inte ha Homebrew.
"""

import json
import os
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import pytest

ROT = Path(__file__).resolve().parents[2]
STARTEN = ROT / "agent" / "start.sh"
I_SANDLADAN = ROT / "agent" / "i_sandladan.sh"
TOLKEN = "/opt/homebrew/bin/python3.12"
NAMN = json.loads((ROT / "agent" / "projekt.json").read_text(encoding="utf-8"))["namn"]
APPEN = {
    "namn": "exempel-agent",
    "app_id": "1000",
    "installation_id": "2000",
    "anvandar_id": "3000",
}
LAGSTA = "0.84.0"

FALSK_NONO = """#!/bin/sh
if [ "$1" = "--version" ]; then
  echo "nono ${FALSK_NONO_VERSION}"
  exit 0
fi
echo "nono $*" >>"${FALSK_LOGG}"
echo "PATH=${PATH}" >>"${FALSK_LOGG}"
"""

FALSK_OP = """#!/bin/sh
echo "op $*" >>"${FALSK_LOGG}"
"""

FALSK_TOLK = f"""#!/bin/sh
echo "tolk $*" >>"${{FALSK_LOGG}}"
exec "{sys.executable}" "$@"
"""

INSTALLNINGAR = (
    "AGENT_NYCKEL=op://agent/nyckel\nAGENT_CLAUDE_TOKEN=op://agent/claude\n"
)

GIT_MILJO = {
    "GIT_CONFIG_NOSYSTEM": "1",
    "GIT_AUTHOR_NAME": "Test",
    "GIT_AUTHOR_EMAIL": "test@example.com",
    "GIT_COMMITTER_NAME": "Test",
    "GIT_COMMITTER_EMAIL": "test@example.com",
}


@dataclass(frozen=True)
class Starten:
    """Hemkatalogen, worktreen och loggen för en start."""

    hem: Path
    worktree: Path
    bin: Path
    logg: Path
    tolk: Path


def _skriv_programmet(fil: Path, text: str) -> None:
    fil.parent.mkdir(parents=True, exist_ok=True)
    fil.write_text(text, encoding="utf-8")
    fil.chmod(0o755)


def _med_tolken(original: Path, kopia: Path, tolk: Path) -> Path:
    """Kopian av skriptet, med den fasta sökvägen till Python 3.12 bytt mot provets tolk."""
    text = original.read_text(encoding="utf-8").replace(TOLKEN, str(tolk))
    kopia.parent.mkdir(parents=True, exist_ok=True)
    kopia.write_text(text, encoding="utf-8")
    kopia.chmod(0o755)
    return kopia


def _git(katalog: Path, hem: Path, *argument: str) -> None:
    miljo = {"PATH": os.environ["PATH"], "HOME": str(hem), **GIT_MILJO}
    subprocess.run(["git", *argument], cwd=katalog, env=miljo, check=True, capture_output=True)


def _klonen(hem: Path) -> Path:
    return hem / ".local" / "share" / f"{NAMN}-agent" / "regler"


def _skriv_klonens_projekt(hem: Path, app: dict[str, str]) -> None:
    installningen = json.loads((ROT / "agent" / "projekt.json").read_text(encoding="utf-8"))
    installningen["app"] = app
    fil = _klonen(hem) / "agent" / "projekt.json"
    fil.write_text(json.dumps(installningen), encoding="utf-8")


def _skapa_hemmet(hem: Path) -> None:
    """Gits inställning som starten kräver, inställningsfilen och klonen."""
    hem.mkdir()
    (hem / ".gitconfig").write_text("[safe]\n\tbareRepository = explicit\n", encoding="utf-8")
    installningar = hem / ".config" / f"{NAMN}-agent" / "installningar"
    installningar.parent.mkdir(parents=True)
    installningar.write_text(INSTALLNINGAR, encoding="utf-8")
    klonen = _klonen(hem)
    shutil.copytree(ROT / "agent", klonen / "agent")
    _skriv_klonens_projekt(hem, APPEN)
    (klonen / "scripts").mkdir()
    for skriptet in ("agentprofil.py", "agentprojekt.py", "agentskyddat.py"):
        shutil.copy(ROT / "scripts" / skriptet, klonen / "scripts" / skriptet)


def _skapa_worktreen(katalog: Path, hem: Path) -> Path:
    """Ett repo med en commit och en adress till origin, och en worktree till det."""
    repo = katalog / "repo"
    repo.mkdir()
    _git(repo, hem, "init", "--quiet")
    _git(repo, hem, "remote", "add", "origin", "https://github.com/exempel/repo.git")
    _git(repo, hem, "commit", "--quiet", "--allow-empty", "--message", "feat: start")
    worktree = katalog / "worktree"
    _git(repo, hem, "worktree", "add", "--quiet", "-b", "gren", str(worktree))
    return worktree


@pytest.fixture
def starten(tmp_path: Path) -> Starten:
    hem = tmp_path / "hem"
    _skapa_hemmet(hem)
    bin_ = tmp_path / "bin"
    _skriv_programmet(bin_ / "nono", FALSK_NONO)
    _skriv_programmet(bin_ / "op", FALSK_OP)
    _skriv_programmet(tmp_path / "tolk" / "python3.12", FALSK_TOLK)
    worktree = _skapa_worktreen(tmp_path, hem)
    return Starten(
        hem=hem,
        worktree=worktree,
        bin=bin_,
        logg=tmp_path / "anrop.log",
        tolk=tmp_path / "tolk" / "python3.12",
    )


def _vanliga_kataloger(starten: Starten) -> list[str]:
    """PATH i starten: de falska programmen, git och systemets kataloger."""
    git = Path(shutil.which("git") or "/usr/bin/git").parent
    return [str(starten.bin), str(git), "/usr/bin", "/bin"]


def _miljon(starten: Starten, nono_version: str, kataloger: list[str]) -> dict[str, str]:
    return {
        "PATH": ":".join(kataloger),
        "HOME": str(starten.hem),
        "AGENT_FRAN_KLONEN": "1",
        "AGENT_TJANSTEKONTO_TOKEN": "falsk-token",
        "FALSK_NONO_VERSION": nono_version,
        "FALSK_LOGG": str(starten.logg),
        **GIT_MILJO,
    }


def _starta(
    starten: Starten,
    nono_version: str = LAGSTA,
    kataloger: list[str] | None = None,
    tolk: Path | None = None,
) -> subprocess.CompletedProcess[str]:
    """Kör klonens kopia av starten, med provets tolk i stället för Python 3.12."""
    kopian = _klonen(starten.hem) / "agent" / "start.sh"
    _med_tolken(STARTEN, kopian, tolk or starten.tolk)
    return subprocess.run(
        ["/bin/bash", str(kopian), "--tjanstekonto-ur-miljon", str(starten.worktree)],
        env=_miljon(starten, nono_version, kataloger or _vanliga_kataloger(starten)),
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def _raderna(logg: Path) -> list[str]:
    if not logg.exists():
        return []
    return logg.read_text(encoding="utf-8").splitlines()


def _anropen(starten: Starten) -> list[str]:
    return _raderna(starten.logg)


def _sessionen_startade(starten: Starten) -> bool:
    return any(anrop.startswith("nono run") for anrop in _anropen(starten))


def _varningarna(resultat: subprocess.CompletedProcess[str]) -> list[str]:
    return [rad for rad in resultat.stderr.splitlines() if "varning" in rad.lower()]


def test_starten_med_den_provade_nono_startar_sessionen_utan_varning(
    starten: Starten,
) -> None:
    resultat = _starta(starten, LAGSTA)

    assert resultat.returncode == 0, resultat.stderr
    assert _sessionen_startade(starten), resultat.stderr
    assert not _varningarna(resultat), resultat.stderr


@pytest.mark.parametrize("versionen", ["0.83.0", "0.9.0", "0.79.12"])
def test_en_aldre_nono_stoppar_starten_innan_sessionen_startar(
    versionen: str, starten: Starten
) -> None:
    """0.9.0 är äldre än 0.84.0, fast texten sorteras efter den."""
    resultat = _starta(starten, versionen)

    assert resultat.returncode != 0, resultat.stderr
    assert not _sessionen_startade(starten), _anropen(starten)
    assert versionen in resultat.stderr, resultat.stderr
    assert LAGSTA in resultat.stderr, resultat.stderr


@pytest.mark.parametrize("versionen", ["0.85.0", "0.84.10", "1.0.0"])
def test_en_nyare_nono_ger_en_varning_och_startar_sessionen(
    versionen: str, starten: Starten
) -> None:
    """Ägaren vet då att skydden bör prövas igen med den nya versionen (beslut R6)."""
    resultat = _starta(starten, versionen)

    assert resultat.returncode == 0, resultat.stderr
    assert _sessionen_startade(starten), resultat.stderr
    assert any(versionen in rad for rad in _varningarna(resultat)), resultat.stderr


def test_starten_loggar_ut_alla_konton_ur_1password(starten: Starten) -> None:
    """med flera inloggade konton loggar `op signout` bara ut ett."""
    resultat = _starta(starten)

    assert resultat.returncode == 0, resultat.stderr
    assert "op signout --all" in _anropen(starten), _anropen(starten)


def _path_som_nono_fick(starten: Starten) -> list[str]:
    raderna = [anrop for anrop in _anropen(starten) if anrop.startswith("PATH=")]
    assert raderna, _anropen(starten)
    return raderna[-1].removeprefix("PATH=").split(":")


def _med_claude_kataloger(starten: Starten) -> list[str]:
    """Ägarens rm-skydd först i PATH, som i terminalen som startar sessionen, och en till
    katalog under `~/.claude/` mitt i."""
    claude = starten.hem / ".claude"
    vanliga = _vanliga_kataloger(starten)
    return [
        str(claude / "rm-guard" / "abc123"),
        *vanliga[:2],
        str(claude / "bin"),
        *vanliga[2:],
    ]


def test_nono_far_path_utan_katalogerna_under_claude_i_hemmet(starten: Starten) -> None:
    """sandlådan nekar att köra ägarens rm-skydd i `~/.claude` (beslut R6)."""
    resultat = _starta(starten, kataloger=_med_claude_kataloger(starten))

    assert resultat.returncode == 0, resultat.stderr
    claude = f"{starten.hem}/.claude/"
    assert not [k for k in _path_som_nono_fick(starten) if k.startswith(claude)], _anropen(starten)


def test_nono_far_ovriga_kataloger_i_path_i_samma_ordning(starten: Starten) -> None:
    resultat = _starta(starten, kataloger=_med_claude_kataloger(starten))

    assert resultat.returncode == 0, resultat.stderr
    assert _path_som_nono_fick(starten) == _vanliga_kataloger(starten), _anropen(starten)


def test_sessionens_git_identitet_ar_projektets_app(starten: Starten) -> None:
    resultat = _starta(starten)

    assert resultat.returncode == 0, resultat.stderr
    sessioner = starten.hem / ".local" / "state" / f"{NAMN}-agent" / "sessioner"
    gitconfig = next(sessioner.glob("*/delat/gitconfig")).read_text(encoding="utf-8")
    assert "\tname = exempel-agent[bot]\n" in gitconfig
    assert "\temail = 3000+exempel-agent[bot]@users.noreply.github.com\n" in gitconfig


def test_utan_appen_i_installningen_startar_ingen_session(starten: Starten) -> None:
    _skriv_klonens_projekt(starten.hem, {})

    resultat = _starta(starten)

    assert resultat.returncode != 0
    assert not _sessionen_startade(starten), _anropen(starten)
    assert "anvandar_id" in resultat.stderr, resultat.stderr


# --- Python 3.12 med fast sökväg (R9 punkt 9) ----------------------------------------------


def _tolkens_anrop(logg: Path) -> list[str]:
    return [rad for rad in _raderna(logg) if rad.startswith("tolk ")]


def _skripten_som_kordes(anropen: list[str]) -> set[str]:
    """Skriptens namn i anrop av formen `tolk -E -s <skript> ...`."""
    return {Path(anrop.split()[3]).name for anrop in anropen}


@pytest.mark.parametrize("skriptet", [STARTEN, I_SANDLADAN], ids=["start.sh", "i_sandladan.sh"])
def test_starten_anropar_python_312_med_fast_sokvag_och_inte_systemets_python(
    skriptet: Path,
) -> None:
    texten = skriptet.read_text(encoding="utf-8")
    assert TOLKEN in texten
    assert "/usr/bin/python3" not in texten


def test_starten_kor_skripten_med_python_312_och_flaggorna_e_och_s(starten: Starten) -> None:
    assert TOLKEN in STARTEN.read_text(encoding="utf-8")
    resultat = _starta(starten)

    assert resultat.returncode == 0, resultat.stderr
    anropen = _tolkens_anrop(starten.logg)
    assert anropen, _anropen(starten)
    assert all(anrop.startswith("tolk -E -s ") for anrop in anropen), anropen
    assert {"agentprojekt.py", "agentprofil.py"} <= _skripten_som_kordes(anropen), anropen


def test_starten_avbryter_med_ett_tydligt_fel_nar_python_312_saknas(
    starten: Starten, tmp_path: Path
) -> None:
    assert TOLKEN in STARTEN.read_text(encoding="utf-8")
    saknas = tmp_path / "saknas" / "python3.12"
    resultat = _starta(starten, tolk=saknas)

    assert resultat.returncode != 0, resultat.stderr
    assert not _sessionen_startade(starten), _anropen(starten)
    assert str(saknas) in resultat.stderr, resultat.stderr


FALSK_TOLK_I_SANDLADAN = """#!/bin/sh
echo "tolk $*" >>"${FALSK_LOGG}"
echo "{}"
"""

FALSK_CLAUDE = """#!/bin/sh
echo "claude $*" >>"${FALSK_LOGG}"
"""


@dataclass(frozen=True)
class Sandladan:
    """Katalogerna och loggen för ett anrop av `agent/i_sandladan.sh` utanför sandlådan."""

    rot: Path
    bin: Path
    logg: Path
    tolk: Path


@pytest.fixture
def sandladan(tmp_path: Path) -> Sandladan:
    """En falsk tolk som skriver `{}` på stdout, och en falsk `claude` först i PATH."""
    bin_ = tmp_path / "bin"
    _skriv_programmet(bin_ / "claude", FALSK_CLAUDE)
    tolk = tmp_path / "tolk" / "python3.12"
    _skriv_programmet(tolk, FALSK_TOLK_I_SANDLADAN)
    return Sandladan(rot=tmp_path, bin=bin_, logg=tmp_path / "anrop.log", tolk=tolk)


def _kor_i_sandladan(sandladan: Sandladan, tolk: Path) -> subprocess.CompletedProcess[str]:
    regler = sandladan.rot / "regler"
    kopian = _med_tolken(I_SANDLADAN, regler / "agent" / "i_sandladan.sh", tolk)
    miljo = {
        "PATH": f"{sandladan.bin}:/usr/bin:/bin",
        "HOME": str(sandladan.rot),
        "CLAUDE_CONFIG_DIR": str(sandladan.rot / "hem" / "claude"),
        "FALSK_LOGG": str(sandladan.logg),
    }
    return subprocess.run(
        ["/bin/sh", str(kopian)],
        cwd=regler,
        env=miljo,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def _claude_startade(sandladan: Sandladan) -> bool:
    return any(rad.startswith("claude ") for rad in _raderna(sandladan.logg))


def test_i_sandladan_kor_skripten_med_python_312_och_flaggorna_e_och_s(
    sandladan: Sandladan,
) -> None:
    assert TOLKEN in I_SANDLADAN.read_text(encoding="utf-8")
    resultat = _kor_i_sandladan(sandladan, sandladan.tolk)

    assert resultat.returncode == 0, resultat.stderr
    assert _claude_startade(sandladan), _raderna(sandladan.logg)
    anropen = _tolkens_anrop(sandladan.logg)
    assert anropen, _raderna(sandladan.logg)
    assert all(anrop.startswith("tolk -E -s ") for anrop in anropen), anropen


def test_i_sandladan_avbryter_med_ett_tydligt_fel_nar_python_312_saknas(
    sandladan: Sandladan,
) -> None:
    assert TOLKEN in I_SANDLADAN.read_text(encoding="utf-8")
    saknas = sandladan.rot / "saknas" / "python3.12"
    resultat = _kor_i_sandladan(sandladan, saknas)

    assert resultat.returncode != 0, resultat.stderr
    assert not _claude_startade(sandladan), _raderna(sandladan.logg)
    assert str(saknas) in resultat.stderr, resultat.stderr
