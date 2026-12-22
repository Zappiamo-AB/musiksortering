"""`make check` blir röd vid varje sorts fel i TypeScript-koden, och `make e2e` mäter
täckningen (T001, R9, constitution II).

Proven kör `make check` i en tillfällig kopia av projektet. Kopian har repots filer utom
`tests/`, en symbolisk länk till repots `node_modules` (inga paket hämtas under provet) och
ett enda fel. I `tests/unit/` finns bara felet och ett tomt Python-prov, så att hookarnas
Python-prov i `make check` inte kör de här proven en gång till.

Proven förutsätter:

- att `make install` har körts, så att `node_modules/` finns i repot,
- en `Makefile` med målet `check` som kör Vitest, lint, formateringen (`--check`) och den
  strikta typkontrollen på `tests/**/*.ts`,
- och målet `e2e` som skriver täckningen i `.tackning/e2e.lcov` (docs/grindar.md, "Formaten").
"""

import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

import pytest

from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
# Sekunder. Marginal över de totala gränserna för testkommandona som `make check` (test och
# pythonprov) och `make e2e` kör (R9 punkt 5). Formateringen, typkontrollen och lint saknar gräns.
KONTROLLENS_GRANS = 600


@dataclass(frozen=True)
class Fel:
    """Ett fel i kopian: filen, innehållet, det utskriften ska nämna och om filen formateras."""

    fil: str
    text: str
    kannetecken: str
    formatera: bool = True


VITEST_TEST = Fel(
    "tests/unit/fallerar.test.ts",
    'import { expect, test } from "vitest";\n\n'
    'test("fallerar med flit", () => {\n  expect(1 + 1).toBe(3);\n});\n',
    "fallerar med flit",
)
LINTFEL = Fel("tests/unit/lintfel.ts", "export const tal: any = 1;\n", "no-explicit-any")
FORMATFEL = Fel(
    "tests/unit/formatfel.ts", "export   const tal=1\n", "formatfel.ts", formatera=False
)
TYPFEL = Fel("tests/unit/typfel.ts", 'export const tal: number = "tre";\n', "TS2322")


def _forutsattningarna() -> None:
    assert (REPOT / "Makefile").is_file(), "Makefile saknas (T004)"
    assert (REPOT / "node_modules").is_dir(), "node_modules saknas: kör make install (T002)"


def _projektets_filer() -> list[str]:
    """Repots filer som git känner till eller inte ignorerar, utom proven och paketen."""
    filer = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    return [fil for fil in filer if not fil.startswith(("tests/", "node_modules/"))]


def _kopiera(kopia: Path) -> None:
    for fil in _projektets_filer():
        if (REPOT / fil).is_file():
            (kopia / fil).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(REPOT / fil, kopia / fil)
    (kopia / "node_modules").symlink_to(REPOT / "node_modules", target_is_directory=True)
    skriv(kopia, "tests/unit/test_tomt.py", "def test_tomt() -> None:\n    pass\n")


def _formatera(kopia: Path, fil: str) -> None:
    """Formaterar filen med projektets Prettier, så att den bara har det fel provet avser."""
    subprocess.run(
        ["npx", "--no-install", "prettier", "--write", fil],
        cwd=kopia,
        capture_output=True,
        check=True,
    )


def _projekt_med(kopia: Path, fel: Fel) -> None:
    _forutsattningarna()
    _kopiera(kopia)
    skriv(kopia, fel.fil, fel.text)
    if fel.formatera:
        _formatera(kopia, fel.fil)


def _make(kopia: Path, mal: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", mal],
        cwd=kopia,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=KONTROLLENS_GRANS,
    )


@pytest.mark.parametrize(
    "fel",
    [
        pytest.param(VITEST_TEST, id="fallerande Vitest-test"),
        pytest.param(LINTFEL, id="lintfel"),
        pytest.param(FORMATFEL, id="formatfel"),
        pytest.param(TYPFEL, id="typfel"),
    ],
)
def test_make_check_blir_rod_vid_felet(tmp_path: Path, fel: Fel) -> None:
    _projekt_med(tmp_path, fel)
    svar = _make(tmp_path, "check")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert fel.kannetecken in utskrift, utskrift


def _projekt_med_tom_e2e(kopia: Path) -> None:
    _forutsattningarna()
    _kopiera(kopia)
    (kopia / "tests/e2e").mkdir(parents=True)


def test_make_e2e_skriver_tackningen_ocksa_nar_e2e_ar_tom(tmp_path: Path) -> None:
    _projekt_med_tom_e2e(tmp_path)
    svar = _make(tmp_path, "e2e")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode == 0, utskrift
    assert (tmp_path / ".tackning/e2e.lcov").is_file(), utskrift
