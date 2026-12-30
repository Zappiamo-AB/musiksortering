"""`make pythonprov` och jobbet *verktyg* i CI kör hookarnas Python-prov parallellt med
`pytest-xdist` (T174, R9 punkt 5, 6 och 10).

Proven kör `make pythonprov` i repot med ett påhittat `uv` först i PATH. Det skriver sina
argument i en logg och kör inga prov, så att provet läser det som målet verkligen startar.

Antalet kärnor är påhittat. Målet får läsa det med Python (`os.cpu_count`), `getconf`, `nproc`
eller `sysctl` ur PATH, och alla svarar med antalet som provet anger.
"""

import os
import shlex
import subprocess
from itertools import pairwise
from pathlib import Path

import pytest
import yaml
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Målet kör bara det påhittade verktyget.
MALETS_GRANS = 60
DATORNS_KARNOR = 28
DE_LASTA_VERSIONERNA = {"pytest==8.4.2", "pyyaml==6.0.4", "pytest-xdist==3.9.0"}

FALSKT_UV = '#!/bin/sh\nprintf "%s\\n" "$@" >"$FALSK_LOGG"\n'
# Python läser in modulen vid starten, eftersom katalogen står i PYTHONPATH.
FALSKA_KARNOR_I_PYTHON = """import os

os.cpu_count = os.process_cpu_count = lambda: {karnor}
os.sched_getaffinity = lambda _pid: set(range({karnor}))
"""
KARNVERKTYGEN = ("getconf", "nproc", "sysctl")
# Det som ett yttre `make pythonprov ARBETARE=...` lämnar i miljön till proven det kör.
FRAN_ETT_YTTRE_MAKE = {"MAKEFLAGS", "MFLAGS", "MAKELEVEL", "MAKEOVERRIDES", "ARBETARE"}


def _skriv_programmet(katalog: Path, namn: str, text: str) -> None:
    skriv(katalog, namn, text).chmod(0o755)


def _falska_programmen(katalog: Path, karnor: int) -> None:
    _skriv_programmet(katalog, "uv", FALSKT_UV)
    for namn in KARNVERKTYGEN:
        _skriv_programmet(katalog, namn, f"#!/bin/sh\necho {karnor}\n")
    skriv(katalog, "sitecustomize.py", FALSKA_KARNOR_I_PYTHON.format(karnor=karnor))


def _miljon(katalog: Path) -> dict[str, str]:
    arvda = {namn: v for namn, v in os.environ.items() if namn not in FRAN_ETT_YTTRE_MAKE}
    return arvda | {
        "PATH": f"{katalog}:{os.environ['PATH']}",
        "PYTHONPATH": str(katalog),
        "FALSK_LOGG": str(katalog / "logg"),
    }


def _make(katalog: Path, *argument: str) -> str:
    """Kör make i repot med de påhittade programmen och svarar med utskriften."""
    svar = subprocess.run(
        ["make", *argument],
        cwd=REPOT,
        env=_miljon(katalog),
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return svar.stdout


def _uvs_argument(katalog: Path, *variabler: str, karnor: int = DATORNS_KARNOR) -> list[str]:
    """Argumenten som `make pythonprov` ger `uv` på en dator med så många kärnor."""
    _falska_programmen(katalog, karnor)
    _make(katalog, "pythonprov", *variabler)
    return (katalog / "logg").read_text(encoding="utf-8").splitlines()


def _vardena(argument: list[str], flaggan: str) -> list[str]:
    """Värdet efter varje förekomst av flaggan."""
    return [varde for namn, varde in pairwise(argument) if namn == flaggan]


def _argumenten_i_ci() -> list[str]:
    flodet = yaml.safe_load((REPOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))
    stegen = flodet["jobs"]["verktyg"]["steps"]
    kommandot = next(
        steg["run"] for steg in stegen if steg.get("name") == "Proven för hookarna och skripten"
    )
    return shlex.split(kommandot)


@pytest.mark.parametrize(
    ("karnor", "arbetare"), [(28, "14"), (6, "3"), (4, "2"), (2, "2"), (1, "2")]
)
def test_make_pythonprov_har_halva_antalet_karnor_och_minst_tva_arbetare(
    tmp_path: Path, karnor: int, arbetare: str
) -> None:
    argument = _uvs_argument(tmp_path, karnor=karnor)
    assert _vardena(argument, "-n") == [arbetare], argument


@pytest.mark.parametrize("arbetare", ["0", "5"])
def test_arbetare_andrar_antalet_i_make_pythonprov(tmp_path: Path, arbetare: str) -> None:
    argument = _uvs_argument(tmp_path, f"ARBETARE={arbetare}")
    assert _vardena(argument, "-n") == [arbetare], argument


def test_make_pythonprov_laser_versionerna(tmp_path: Path) -> None:
    argument = _uvs_argument(tmp_path)
    assert set(_vardena(argument, "--with")) == DE_LASTA_VERSIONERNA


def test_ci_laser_samma_versioner_som_make_pythonprov(tmp_path: Path) -> None:
    i_makefile = set(_vardena(_uvs_argument(tmp_path), "--with"))
    i_ci = set(_vardena(_argumenten_i_ci(), "--with"))
    assert i_ci == i_makefile == DE_LASTA_VERSIONERNA


def test_ci_kor_proven_med_en_arbetare_per_karna() -> None:
    argument = _argumenten_i_ci()
    assert _vardena(argument, "-n") == ["auto"], argument


def test_make_pythonprov_har_kvar_tidsgransen_pa_180_sekunder(tmp_path: Path) -> None:
    _falska_programmen(tmp_path, DATORNS_KARNOR)
    kommandot = _make(tmp_path, "-n", "pythonprov")
    assert "scripts/tidsgrans.py 180 -- uv run" in kommandot
