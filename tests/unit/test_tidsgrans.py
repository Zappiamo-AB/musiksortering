"""Den totala tidsgränsen på testkommandona (T001, R9 punkt 5).

Gränssnittet som proven förutsätter:

    python3 scripts/tidsgrans.py <sekunder> -- <kommando> [argument ...]

- Kommandot körs med stdin, stdout och stderr ärvda från tidsgrans.py.
- Hinner kommandot klart inom gränsen svarar tidsgrans.py med kommandots egen slutkod.
- Överskrider kommandot gränsen avbryts hela processgruppen, också barnprocesserna, och
  tidsgrans.py svarar med slutkoden 124, som GNU `timeout`.
"""

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest

TIDSGRANS = Path(__file__).resolve().parents[2] / "scripts" / "tidsgrans.py"
OVERSKRIDEN = 124
LANG_SOMN = "30"  # längre än både gränsen och provets egen tidsgräns
PROVETS_GRANS = 15  # sekunder, så att ett prov som inte avbryts fallerar i stället för att hänga


def _kor(sekunder: str, *kommando: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(TIDSGRANS), sekunder, "--", *kommando],
        capture_output=True,
        text=True,
        check=False,
        timeout=PROVETS_GRANS,
    )


def _lever(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def _avslutad_inom(pid: int, sekunder: float) -> bool:
    """Om processen är borta inom några sekunder. Den som tar över en föräldralös process
    behöver en kort stund på sig att städa bort den."""
    slut = time.monotonic() + sekunder
    while _lever(pid) and time.monotonic() < slut:
        time.sleep(0.1)
    return not _lever(pid)


@pytest.mark.parametrize("slutkod", [0, 3])
def test_ett_kommando_inom_gransen_behaller_sin_slutkod(slutkod: int) -> None:
    svar = _kor("10", "sh", "-c", f"echo klart; exit {slutkod}")
    assert svar.returncode == slutkod, svar.stderr
    assert "klart" in svar.stdout


def test_ett_kommando_som_overskrider_gransen_avbryts_med_slutkod_124() -> None:
    borjade = time.monotonic()
    svar = _kor("1", "sleep", LANG_SOMN)
    assert svar.returncode == OVERSKRIDEN, svar.stderr
    assert time.monotonic() - borjade < 10


def test_barnprocesserna_avbryts_ocksa_nar_gransen_overskrids(tmp_path: Path) -> None:
    pidfil = tmp_path / "barnet.pid"
    svar = _kor("1", "sh", "-c", f"sleep {LANG_SOMN} & echo $! > {pidfil}; wait")
    assert svar.returncode == OVERSKRIDEN, svar.stderr
    barnet = int(pidfil.read_text(encoding="utf-8"))
    assert _avslutad_inom(barnet, 5), "barnprocessen lever kvar efter gränsen"
