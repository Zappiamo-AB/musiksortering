"""Starten av en autonom session: versionen av nono, utloggningen ur 1Password och PATH utan
ägarens Claude-katalog (beslut R6).

`agent/start.sh` körs här utanför sandlådan i en temporär hemkatalog, med en klon som bara
har det starten läser (`agent/` och profilens skript), en worktree till ett litet
repo och falska `nono` och `op` först i PATH. De falska programmen skriver sina argument i en
logg, den falska `nono` också sin PATH, och `nono --version` svarar med versionen i
`FALSK_NONO_VERSION`, i samma form som nono själv (`nono 0.84.0`).
Med `AGENT_FRAN_KLONEN=1` hämtar starten inte `main`. Klonens `agent/projekt.json` är mallens,
med exempelprojektets app och ett kort namn, och katalogerna heter efter projektets namn. Namnet
och hemkatalogens sökväg är korta, eftersom profilen avvisar en sessionskatalog som är för lång för
en socket (R9 punkt 11).

Den lägsta och den prövade versionen av nono är 0.84.0 (beslut R6): en äldre
nono stoppar starten med ett fel innan sessionen startar, och en nyare ger en varning.

Starten (`agent/start.sh` och `agent/i_sandladan.sh`) kör skripten med den fasta sökvägen
`/opt/homebrew/bin/python3.12 -E -s` och avbryter med ett fel när tolken saknas (R9 punkt 9).
Proven kör en kopia av skriptet där den sökvägen är bytt mot en falsk tolk, som skriver sina
argument i loggen och kör provets egen Python, eller mot en sökväg som inte finns. Datorn
behöver alltså inte ha Homebrew.

Node är också falsk: en installation i den temporära hemkatalogen, som starten når genom en länk i
PATH. Starten kräver Node bara när klonen har en `.nvmrc` (R9 punkt 11).
"""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import pytest

ROT = Path(__file__).resolve().parents[2]
STARTEN = ROT / "agent" / "start.sh"
I_SANDLADAN = ROT / "agent" / "i_sandladan.sh"
TOLKEN = "/opt/homebrew/bin/python3.12"
NAMN = "prov"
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

INSTALLNINGAR = "AGENT_NYCKEL=op://agent/nyckel\nAGENT_CLAUDE_TOKEN=op://agent/claude\n"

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
    installningen["namn"] = NAMN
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
def hem() -> Iterator[Path]:
    """En egen temporär hemkatalog med kort sökväg. `tmp_path` är för lång för en socket."""
    with tempfile.TemporaryDirectory(prefix="start-", dir="/tmp") as katalog:
        yield Path(katalog).resolve() / "hem"


@pytest.fixture
def starten(tmp_path: Path, hem: Path) -> Starten:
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


def _sessionens_fil(starten: Starten, namn: str) -> Path:
    """Filen som starten skrev bredvid loggen för den enda sessionen."""
    sessioner = starten.hem / ".local" / "state" / f"{NAMN}-agent" / "sessioner"
    (fil,) = sessioner.glob(f"*/{namn}")
    return fil


def test_sessionens_git_identitet_ar_projektets_app(starten: Starten) -> None:
    resultat = _starta(starten)

    assert resultat.returncode == 0, resultat.stderr
    gitconfig = _sessionens_fil(starten, "delat/gitconfig").read_text(encoding="utf-8")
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


# --- Node i sandlådan (R9 punkt 11) --------------------------------------------------------


def _skriv_nvmrc(katalog: Path, huvudversion: str) -> None:
    (katalog / ".nvmrc").write_text(f"{huvudversion}\n", encoding="utf-8")


def _installera_node(starten: Starten, katalogen: str, version: str) -> Path:
    """Node i `<katalogen>/bin/node`, och en länk till den genom en länk först i PATH."""
    roten = starten.hem / ".local" / "share" / "nvm" / katalogen
    _skriv_programmet(roten / "bin" / "node", f"#!/bin/sh\necho {version}\n")
    lanken = starten.hem / "alias"
    lanken.symlink_to(roten)
    (starten.bin / "node").symlink_to(lanken / "bin" / "node")
    return roten


def _profilen(starten: Starten) -> dict[str, dict[str, object]]:
    return json.loads(_sessionens_fil(starten, "profil.json").read_text(encoding="utf-8"))


def _lasbart(starten: Starten) -> set[str]:
    lasbart = _profilen(starten)["filesystem"]["read"]
    assert isinstance(lasbart, list)
    return set(lasbart)


def _cachen(starten: Starten) -> Path:
    return starten.hem / ".cache" / "opentofu-providers"


def _startade(starten: Starten, resultat: subprocess.CompletedProcess[str]) -> None:
    assert resultat.returncode == 0, resultat.stderr
    assert _sessionen_startade(starten), resultat.stderr


def _stoppades_for_node(starten: Starten, resultat: subprocess.CompletedProcess[str]) -> None:
    assert resultat.returncode != 0, "starten gick igenom"
    assert not _sessionen_startade(starten), _anropen(starten)
    assert "node" in resultat.stderr.lower(), resultat.stderr


def test_profilen_far_nodes_rot_och_cachen_och_inget_mer(starten: Starten) -> None:
    """Länkarna i PATH följs till installationen. Katalogen ovanför har de andra versionerna."""
    _skriv_nvmrc(_klonen(starten.hem), "24")
    roten = _installera_node(starten, "v24.24.0", "v24.24.0")

    _startade(starten, _starta(starten))

    vantat = {str(_klonen(starten.hem)), str(roten), str(_cachen(starten))}
    assert _lasbart(starten) == vantat


def test_nodes_bin_ligger_forst_i_sessionens_path(starten: Starten) -> None:
    _skriv_nvmrc(_klonen(starten.hem), "24")
    roten = _installera_node(starten, "v24.24.0", "v24.24.0")

    _startade(starten, _starta(starten, kataloger=_med_claude_kataloger(starten)))

    assert _path_som_nono_fick(starten) == [str(roten / "bin"), *_vanliga_kataloger(starten)]


@pytest.mark.parametrize(
    "katalogen", [".local", "default", "kopia-av-v24.24.0", "v24.24.0 kopia", "v24.projekt"]
)
def test_en_node_utan_egen_versionskatalog_stoppar_starten(
    katalogen: str, starten: Starten
) -> None:
    """En rot som `~/.local` skulle ge sessionen läsrätt till mycket mer än Node."""
    _skriv_nvmrc(_klonen(starten.hem), "24")
    _installera_node(starten, katalogen, "v24.24.0")

    _stoppades_for_node(starten, _starta(starten))


@pytest.mark.parametrize("versionen", ["v22.24.0", "v26.7.0", "v2.4.0", "v240.1.0"])
def test_en_annan_huvudversion_an_nvmrc_stoppar_starten(versionen: str, starten: Starten) -> None:
    """2 och 240 är andra huvudversioner än 24, fast texterna liknar varandra."""
    _skriv_nvmrc(_klonen(starten.hem), "24")
    _installera_node(starten, versionen, versionen)

    _stoppades_for_node(starten, _starta(starten))


def test_starten_stoppas_nar_ingen_node_finns_i_path(starten: Starten) -> None:
    _skriv_nvmrc(_klonen(starten.hem), "24")
    # Bara de program som starten kör, så att datorns egen Node inte syns.
    git = shutil.which("git")
    assert git is not None
    (starten.bin / "git").symlink_to(git)
    systemets = [k for k in ("/usr/bin", "/bin") if not (Path(k) / "node").exists()]

    _stoppades_for_node(starten, _starta(starten, kataloger=[str(starten.bin), *systemets]))


@pytest.mark.parametrize("i_worktreen", ["22", "26"])
def test_versionen_i_worktreens_nvmrc_slapper_inte_igenom_en_annan_node(
    i_worktreen: str, starten: Starten
) -> None:
    """En session kan skriva i worktreen, så versionen läses ur klonen av main."""
    _skriv_nvmrc(_klonen(starten.hem), "24")
    _skriv_nvmrc(starten.worktree, i_worktreen)
    versionen = f"v{i_worktreen}.7.0"
    _installera_node(starten, versionen, versionen)

    _stoppades_for_node(starten, _starta(starten))


def test_versionen_i_worktreens_nvmrc_stoppar_inte_klonens_version(starten: Starten) -> None:
    _skriv_nvmrc(_klonen(starten.hem), "24")
    _skriv_nvmrc(starten.worktree, "22")
    roten = _installera_node(starten, "v24.24.0", "v24.24.0")

    _startade(starten, _starta(starten))

    assert str(roten) in _lasbart(starten)


@pytest.mark.parametrize("i_nvmrc", ["v24", "v24.24.0"])
def test_nvmrc_far_ha_v_och_en_hel_version(i_nvmrc: str, starten: Starten) -> None:
    """Bara huvudversionen jämförs, så en annan version av Node 24 godtas."""
    _skriv_nvmrc(_klonen(starten.hem), i_nvmrc)
    roten = _installera_node(starten, "v24.11.0", "v24.11.0")

    _startade(starten, _starta(starten))

    assert str(roten) in _lasbart(starten)


@pytest.mark.parametrize("aliaset", ["lts/*", "node"])
def test_ett_alias_i_nvmrc_stoppar_starten(aliaset: str, starten: Starten) -> None:
    """Ett alias säger inte vilken huvudversion projektet behöver."""
    _skriv_nvmrc(_klonen(starten.hem), aliaset)
    _installera_node(starten, "v24.24.0", "v24.24.0")

    _stoppades_for_node(starten, _starta(starten))


def test_utan_nvmrc_i_klonen_far_sessionen_ingen_node(starten: Starten) -> None:
    """Projektet behöver då inte Node. En `.nvmrc` i worktreen ändrar inte det."""
    _skriv_nvmrc(starten.worktree, "24")
    _installera_node(starten, "v24.24.0", "v24.24.0")

    _startade(starten, _starta(starten))

    assert _lasbart(starten) == {str(_klonen(starten.hem)), str(_cachen(starten))}
    assert _path_som_nono_fick(starten) == _vanliga_kataloger(starten)


# --- Cachen, sockets och OpenTofus inställning (R9 punkt 11) ---------------------------------


def _i_sessionens_miljo(starten: Starten, variabeln: str) -> Path:
    satta = _profilen(starten)["environment"]["set_vars"]
    assert isinstance(satta, dict)
    assert variabeln in satta, satta
    return Path(satta[variabeln])


def test_starten_skapar_cachen_for_providers_om_den_saknas(starten: Starten) -> None:
    _startade(starten, _starta(starten))

    assert _cachen(starten).is_dir()
    assert str(_cachen(starten)) in _lasbart(starten)


def test_starten_behaller_innehallet_i_cachen(starten: Starten) -> None:
    providern = _cachen(starten) / "registry.opentofu.org" / "provider"
    providern.parent.mkdir(parents=True)
    providern.write_text("provider\n", encoding="utf-8")

    _startade(starten, _starta(starten))

    assert providern.read_text(encoding="utf-8") == "provider\n"
    assert str(_cachen(starten)) in _lasbart(starten)


def test_starten_skapar_katalogen_for_sockets(starten: Starten) -> None:
    _startade(starten, _starta(starten))

    assert _i_sessionens_miljo(starten, "PLUGIN_UNIX_SOCKET_DIR").is_dir()


def test_opentofus_installning_ar_en_tom_fil(starten: Starten) -> None:
    _startade(starten, _starta(starten))

    assert _i_sessionens_miljo(starten, "TF_CLI_CONFIG_FILE").read_bytes() == b""
