"""Node, cachen för OpenTofus providers och sockets i en riktig nono-sandlåda (R9 punkt 11).

Sessionen får läsa Nodes rot och cachen men inte skriva i dem, och inte läsa katalogen ovanför
roten. En unix-socket går bara att öppna i `<sessionens katalog>/s`, och TCP-portar är nekade.
Varje prov gör försöket i sandlådan. Proven hoppas över där nono eller den fasta tolken saknas,
och i nono. Sandlådan står i `tests/hjalp/nonosandlada.py`.
"""

from __future__ import annotations

import dataclasses
import socket
import sys
from collections.abc import Iterator
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hjalp"))

import agentprofil as skript
from exempelprojekt import EXEMPEL
from nonosandlada import (
    KRAVER_NONO,
    Sandlada,
    kort_katalog,
    nekades,
    sessionen,
    skapa_worktree,
    skriv_profilen,
)

pytestmark = KRAVER_NONO

LAS = "import sys; print(open(sys.argv[1]).read())"
LISTA = "import os, sys; print(os.listdir(sys.argv[1]))"
SKRIV = "import sys; open(sys.argv[1], 'w').write('utbytt')"
TA_BORT = "import os, sys; os.remove(sys.argv[1])"
OPPNA_SOCKET = """
import socket, sys
lyssnare = socket.socket(socket.AF_UNIX)
lyssnare.bind(sys.argv[1])
lyssnare.listen()
socket.socket(socket.AF_UNIX).connect(sys.argv[1])
"""
ANSLUT = "import socket, sys; socket.socket(socket.AF_UNIX).connect(sys.argv[1])"
OPPNA_PORT = "import socket; socket.socket().bind(('127.0.0.1', 0))"

# Så heter en providers socket, med det längsta talet.
SOCKETEN = "plugin4294967295"


@dataclasses.dataclass(frozen=True)
class Miljon:
    sandlada: Sandlada
    rot: Path

    @property
    def versionerna(self) -> Path:
        return self.rot / "nvm"

    @property
    def node(self) -> Path:
        return self.versionerna / "v24.24.0" / "bin" / "node"

    @property
    def annan_node(self) -> Path:
        return self.versionerna / "v26.7.0" / "bin" / "node"

    @property
    def providern(self) -> Path:
        return self.rot / "cache" / "provider"


def _skriv_innehallet(miljon: Miljon) -> None:
    for fil in (miljon.node, miljon.annan_node, miljon.providern):
        fil.parent.mkdir(parents=True)
        fil.write_text("original", encoding="utf-8")
    for katalog in (miljon.sandlada.hem / "s", miljon.sandlada.hem / "annan"):
        katalog.mkdir(parents=True)


@pytest.fixture
def miljon(monkeypatch: pytest.MonkeyPatch) -> Iterator[Miljon]:
    """Allt ligger där basprofilen inte ger någon rätt, så att bara sessionens profil avgör."""
    monkeypatch.setattr(skript, "PROJEKT", EXEMPEL)
    with kort_katalog() as rot:
        worktree = skapa_worktree(rot)
        miljon = Miljon(Sandlada(worktree, rot / "hem", rot / "profil.json"), rot)
        _skriv_innehallet(miljon)
        session = dataclasses.replace(
            sessionen(rot, worktree, miljon.sandlada.hem),
            node_rot=str(miljon.node.parents[1]),
            providercache=str(miljon.providern.parent),
        )
        skriv_profilen(rot, session, skript.KARNANS_VARDAR)
        yield miljon


@pytest.mark.parametrize("filen", ["node", "providern"])
def test_nodes_rot_och_cachen_gar_att_lasa_i_sandladan(filen: str, miljon: Miljon) -> None:
    svar = miljon.sandlada.kor_python(LAS, str(getattr(miljon, filen)))
    assert svar.stdout == "original\n", svar.stderr


def test_en_annan_version_av_node_gar_inte_att_lasa_i_sandladan(miljon: Miljon) -> None:
    svar = miljon.sandlada.kor_python(LAS, str(miljon.annan_node))
    assert nekades(svar), svar.stdout + svar.stderr


def test_katalogen_ovanfor_nodes_rot_gar_inte_att_lasa_i_sandladan(miljon: Miljon) -> None:
    svar = miljon.sandlada.kor_python(LISTA, str(miljon.versionerna))
    assert nekades(svar), svar.stdout + svar.stderr


@pytest.mark.parametrize("forsok", [SKRIV, TA_BORT], ids=["skriv", "ta-bort"])
def test_en_fil_i_sessionens_katalog_gar_att_andra_i_sandladan(forsok: str, miljon: Miljon) -> None:
    """Visar att försöken nedan nekas av sandlådan och inte av ett trasigt prov."""
    fil = miljon.sandlada.hem / "fil"
    fil.write_text("original", encoding="utf-8")
    svar = miljon.sandlada.kor_python(forsok, str(fil))
    assert svar.returncode == 0, svar.stderr


@pytest.mark.parametrize("forsok", [SKRIV, TA_BORT], ids=["skriv", "ta-bort"])
@pytest.mark.parametrize("filen", ["node", "providern"])
def test_nodes_rot_och_cachen_gar_inte_att_andra_i_sandladan(
    filen: str, forsok: str, miljon: Miljon
) -> None:
    """En session ska inte kunna byta ut en Node eller en provider som ägaren sedan kör."""
    fil = getattr(miljon, filen)
    svar = miljon.sandlada.kor_python(forsok, str(fil))
    assert nekades(svar), svar.stdout + svar.stderr
    assert fil.read_text(encoding="utf-8") == "original"


@pytest.mark.parametrize("filen", ["node", "providern"])
def test_en_ny_fil_i_nodes_rot_eller_cachen_nekas_i_sandladan(filen: str, miljon: Miljon) -> None:
    ny = getattr(miljon, filen).parent / "ny"
    svar = miljon.sandlada.kor_python(SKRIV, str(ny))
    assert nekades(svar), svar.stdout + svar.stderr
    assert not ny.exists()


def test_en_socket_gar_att_oppna_i_sessionens_katalog_for_sockets(miljon: Miljon) -> None:
    svar = miljon.sandlada.kor_python(OPPNA_SOCKET, str(miljon.sandlada.hem / "s" / SOCKETEN))
    assert svar.returncode == 0, svar.stderr


@pytest.mark.parametrize("platsen", ["hem", "hem/annan", "worktree"])
def test_en_socket_gar_inte_att_oppna_pa_en_annan_skrivbar_plats(
    platsen: str, miljon: Miljon
) -> None:
    svar = miljon.sandlada.kor_python(OPPNA_SOCKET, str(miljon.rot / platsen / SOCKETEN))
    assert nekades(svar), svar.stdout + svar.stderr


def test_sessionen_kan_inte_ansluta_till_en_socket_utanfor_sin_katalog(miljon: Miljon) -> None:
    """Som en agent eller docker på ägarens dator, som lyssnar utanför sandlådan."""
    platsen = str(miljon.sandlada.hem / "annan" / "utanfor")
    with socket.socket(socket.AF_UNIX) as lyssnare:
        lyssnare.bind(platsen)
        lyssnare.listen()
        svar = miljon.sandlada.kor_python(ANSLUT, platsen)
    assert nekades(svar), svar.stdout + svar.stderr


def test_en_tcp_port_gar_inte_att_oppna_i_sandladan(miljon: Miljon) -> None:
    svar = miljon.sandlada.kor_python(OPPNA_PORT)
    assert nekades(svar), svar.stdout + svar.stderr
