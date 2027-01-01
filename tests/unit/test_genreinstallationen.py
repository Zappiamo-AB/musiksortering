"""`installera.fish` installerar genreredigeraren och kommandot `genre` (T212, R25 punkt 4).

Proven kör skriptet med en tillfällig hemkatalog, så att inget skrivs i användarens. Kommandot
får en mapp som inte finns: då svarar verktyget med den fullständiga sökvägen och avslutas innan
gränssnittet startar. uv:s cache och Python ligger kvar där de är, eftersom uv annars letar efter
dem i den tillfälliga hemkatalogen.

Utan fish hoppas proven över. Det syns som en varning i utskriften, också med `pytest -q`.
"""

import shutil
import subprocess
import sys
import warnings
from dataclasses import dataclass
from pathlib import Path

import pytest

REPOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOT / "tests/hjalp"))

from genreverktyget import VERKTYGET, kor, med_falskt_uv, ren_miljo, uvs_argument

# Sekunder. Marginal för att uv första gången hämtar verktygets paket.
GRANSEN = 180
INSTALLERADE = (
    "genreredigerare.py",
    "genregissning.py",
    "pyproject.toml",
    "uv.lock",
    "COPYING",
)
TIDIGARE_I_BIN = ("genreredigerare.py", "genregissning.py")


def _uvs_katalog(*fragan: str) -> str:
    svar = subprocess.run(["uv", *fragan], capture_output=True, text=True, check=True)
    return svar.stdout.strip()


@dataclass(frozen=True)
class Hemmet:
    """Den tillfälliga hemkatalogen och miljön som pekar på den."""

    rot: Path
    miljon: dict[str, str]

    @property
    def verktyget(self) -> Path:
        return self.rot / ".local/share/genreredigerare"

    def installera(self) -> None:
        skriptet = str(VERKTYGET / "installera.fish")
        svar = kor(["fish", skriptet], self.rot, self.miljon, GRANSEN)
        assert svar.returncode == 0, svar.stdout + svar.stderr


@pytest.fixture
def hemmet(tmp_path: Path) -> Hemmet:
    if shutil.which("fish") is None:
        skalet = "fish saknas, så installationen av genreredigeraren är inte provad"
        warnings.warn(skalet, stacklevel=1)
        pytest.skip(skalet)
    rot = (tmp_path / "hem").resolve()
    rot.mkdir()
    # XDG-variablerna pekar annars på användarens egna kataloger.
    miljon = {namn: v for namn, v in ren_miljo().items() if not namn.startswith("XDG_")}
    uvs = {
        "UV_CACHE_DIR": _uvs_katalog("cache", "dir"),
        "UV_PYTHON_INSTALL_DIR": _uvs_katalog("python", "dir"),
    }
    return Hemmet(rot, miljon | uvs | {"HOME": str(rot)})


def test_installationen_kopierar_verktyget_lasningen_och_licensen(hemmet: Hemmet) -> None:
    hemmet.installera()
    saknas = [namn for namn in INSTALLERADE if not (hemmet.verktyget / namn).is_file()]
    assert saknas == []
    for namn in INSTALLERADE:
        assert (hemmet.verktyget / namn).read_bytes() == (VERKTYGET / namn).read_bytes(), namn


def test_kommandot_genre_fungerar_fran_vilken_mapp_som_helst(hemmet: Hemmet) -> None:
    """Sökvägen är relativ till mappen som användaren står i, inte till verktyget."""
    hemmet.installera()
    musiken = hemmet.rot / "Min musik"
    musiken.mkdir()
    svar = kor(["fish", "-c", "genre 'finns inte'"], musiken, hemmet.miljon, GRANSEN)
    assert f"{musiken}/finns inte är ingen mapp." in svar.stderr, svar.stdout + svar.stderr
    assert svar.returncode != 0


def test_kommandot_genre_kor_den_installerade_lasta_miljon(hemmet: Hemmet, tmp_path: Path) -> None:
    hemmet.installera()
    miljon = med_falskt_uv(hemmet.miljon, tmp_path)
    svar = kor(["fish", "-c", "genre Osorterat"], hemmet.rot, miljon, GRANSEN)
    argument = uvs_argument(tmp_path)
    assert svar.returncode == 0, svar.stderr
    assert argument[0] == "run", argument
    assert "--frozen" in argument, argument
    assert any(str(hemmet.verktyget) in varde for varde in argument), argument
    assert argument[-1] == "Osorterat", argument


def test_installationen_tar_bort_den_tidigare_versionen_i_bin(hemmet: Hemmet) -> None:
    katalogen = hemmet.rot / "bin"
    katalogen.mkdir()
    for namn in (*TIDIGARE_I_BIN, "annat.py"):
        (katalogen / namn).write_text("# tidigare\n", encoding="utf-8")
    hemmet.installera()
    assert [fil.name for fil in katalogen.iterdir()] == ["annat.py"]


def test_en_ny_installation_uppdaterar_den_tidigare(hemmet: Hemmet) -> None:
    hemmet.installera()
    fil = hemmet.verktyget / "genreredigerare.py"
    fil.parent.mkdir(parents=True, exist_ok=True)
    fil.write_text("# en äldre version\n", encoding="utf-8")
    hemmet.installera()
    assert fil.read_bytes() == (VERKTYGET / "genreredigerare.py").read_bytes()
