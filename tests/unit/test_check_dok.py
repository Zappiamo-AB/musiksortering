"""`make check-dok` kontrollerar en ändring som bara rör dokument: kravmatrisens grind och att
uppgifts-id:na är unika i alla specar (T174, R9 punkt 10).

Proven kör målet i en tillfällig kopia av projektets filer, med proven, eftersom målet kör ett av
dem. `ARBETARE=0` gör att kopian inte startar egna arbetare.
"""

import shutil
import subprocess
from pathlib import Path

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Marginal för att uv första gången hämtar pytest.
MALETS_GRANS = 120
UPPGIFTERNA = "specs/001-arbetssatt/tasks.md"
DUBBELT_ID = "T999"
SAMMA_ID_TVA_GANGER = f"\n- [ ] {DUBBELT_ID} En uppgift\n- [ ] {DUBBELT_ID} En annan uppgift\n"


def _projektets_filer() -> list[str]:
    """Repots filer som git känner till eller inte ignorerar."""
    return subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()


def _kopiera(kopia: Path) -> None:
    for fil in _projektets_filer():
        if (REPOT / fil).is_file():
            (kopia / fil).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPOT / fil, kopia / fil)


def _make(katalog: Path, *argument: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", *argument, "ARBETARE=0"],
        cwd=katalog,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=MALETS_GRANS,
    )


def _kommandona(mal: str) -> list[str]:
    """Raderna som `make -n` skulle köra i repot, utan att köra dem."""
    svar = _make(REPOT, "-n", mal)
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return svar.stdout.splitlines()


def test_make_check_dok_kor_kravmatrisens_grind() -> None:
    kommandona = _kommandona("check-dok")
    saknas = [rad for rad in _kommandona("kravmatrisgrind") if rad not in kommandona]
    assert not saknas, f"make check-dok kör inte {saknas}"


def test_make_check_dok_ar_gron_nar_uppgifts_id_ar_unika(tmp_path: Path) -> None:
    _kopiera(tmp_path)
    svar = _make(tmp_path, "check-dok")
    assert svar.returncode == 0, svar.stdout + svar.stderr


def test_make_check_dok_blir_rod_vid_ett_dubbelt_uppgifts_id(tmp_path: Path) -> None:
    _kopiera(tmp_path)
    with (tmp_path / UPPGIFTERNA).open("a", encoding="utf-8") as fil:
        fil.write(SAMMA_ID_TVA_GANGER)
    svar = _make(tmp_path, "check-dok")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert DUBBELT_ID in utskrift, utskrift
