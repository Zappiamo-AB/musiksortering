"""`make check` blir röd när en regel i `config/sortering/genrer.json` pekar på en genre utanför
listan (T083, R20 punkt 3 i 002-sortering, FR-013).

Provet kör `make check` i en tillfällig kopia av hela projektet, med en symbolisk länk till repots
`node_modules`, så att inga paket hämtas. Bara regeln skiljer kopian från repot. Hookarnas
Python-prov är avstängda i kopian (`PYTHONPROV=nej`), så att provet inte kör sig självt, och
`ARBETARE=0` gör att kopian aldrig startar egna arbetare (R9 punkt 10).

Provet förutsätter att kontrollen skriver ut genren som regeln pekar på.
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from grindprojekt import skriv_json

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Ryms i den totala gränsen för `make pythonprov` (R9 punkt 5).
KONTROLLENS_GRANS = 150
GENRERNA = "config/sortering/genrer.json"
UTANFOR_LISTAN = "Smygpolka"
FELAKTIG_REGEL = {
    "genrer": ["House", "Lounge", "Pop", "EDM", "Disco"],
    "regler": [{"tagg": "Nu Disco", "genre": UTANFOR_LISTAN}],
}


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
    assert (REPOT / "node_modules").is_dir(), "node_modules saknas: kör make install"
    for fil in _projektets_filer():
        if (REPOT / fil).is_file():
            (kopia / fil).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPOT / fil, kopia / fil)
    (kopia / "node_modules").symlink_to(REPOT / "node_modules", target_is_directory=True)


def _formatera(kopia: Path, fil: str) -> None:
    """Formaterar filen med projektets Prettier, så att regeln är det enda felet."""
    subprocess.run(
        ["npx", "--no-install", "prettier", "--write", fil],
        cwd=kopia,
        capture_output=True,
        check=True,
    )


def test_make_check_blir_rod_nar_en_regel_pekar_pa_en_genre_utanfor_listan(
    tmp_path: Path,
) -> None:
    _kopiera(tmp_path)
    skriv_json(tmp_path, GENRERNA, FELAKTIG_REGEL)
    _formatera(tmp_path, GENRERNA)

    svar = subprocess.run(
        ["make", "check", "PYTHONPROV=nej", "ARBETARE=0"],
        cwd=tmp_path,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=KONTROLLENS_GRANS,
    )

    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert UTANFOR_LISTAN in utskrift, utskrift
