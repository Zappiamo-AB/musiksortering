"""`make check` blir röd vid varje sorts fel i TypeScript-koden, vid en okörd gren i
domänlagret och vid en Vitest-märkning som inte stämmer med namnet, `make typkontroll` fäller
syntax som Node inte kan ta bort, och `make e2e` mäter täckningen (T001, T048, T059, R9 punkt 7,
R22 punkt 3 i 002-sortering, constitution II).

Proven kör `make check` i en tillfällig kopia av projektet. Kopian har repots filer utom
`tests/`, `src/` och täckningens baslinje, som hör ihop med `src/`, en symbolisk länk till
repots `node_modules` (inga paket hämtas under provet) och ett enda fel. I `tests/unit/` finns
bara felet och ett tomt Python-prov, så att hookarnas Python-prov i `make check` inte kör de
här proven en gång till. `ARBETARE=0` gör att kopian inte startar egna arbetare (R9 punkt 10).

Proven förutsätter:

- att `make install` har körts, så att `node_modules/` finns i repot,
- en `Makefile` med målet `check` som kör Vitest, lint, formateringen (`--check`) och den
  strikta typkontrollen på `tests/**/*.ts`, och efter testerna täckningsgrinden och
  kravmatrisens grind,
- och målet `e2e` som skriver täckningen i `.tackning/e2e.lcov` (docs/grindar.md, "Formaten").
"""

import json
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
# Det som inte följer med till kopian: proven, projektets egen kod med sin täckning, och paketen.
UTANFOR_KOPIAN = ("tests/", "src/", "config/tackning-baslinje.json", "node_modules/")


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
    """Repots filer som git känner till eller inte ignorerar, utom UTANFOR_KOPIAN."""
    filer = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard"],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    return [fil for fil in filer if not fil.startswith(UTANFOR_KOPIAN)]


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
        ["make", mal, "ARBETARE=0"],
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


KONFIGURATIONENS_FORMATFEL = Fel(
    "config/sortering/formatfel.json", '{"genrer":   []}\n', "formatfel.json", formatera=False
)


def test_make_formatkontroll_faller_en_felformaterad_konfiguration(tmp_path: Path) -> None:
    """Prettiers formatkontroll omfattar `config/sortering/` (T084 i 002-sortering)."""
    _projekt_med(tmp_path, KONFIGURATIONENS_FORMATFEL)
    svar = _make(tmp_path, "formatkontroll")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert KONFIGURATIONENS_FORMATFEL.kannetecken in utskrift, utskrift


# --- Typkontrollen fäller det som Node inte kan köra direkt (T059, R22 punkt 3) ------------

ENUM = Fel(
    "src/bibliotek/doman/lage.ts",
    'export enum Lage {\n  Pa = "pa",\n  Av = "av",\n}\n',
    "TS1294",
)
IMPORT_MED_TS = {
    "src/bibliotek/doman/ett.ts": "export const ett = 1;\n",
    "src/bibliotek/doman/tva.ts": 'import { ett } from "./ett.ts";\n\n'
    "export const tva: number = ett + 1;\n",
}


def test_make_typkontroll_faller_ett_enum(tmp_path: Path) -> None:
    _projekt_med(tmp_path, ENUM)
    svar = _make(tmp_path, "typkontroll")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert ENUM.kannetecken in utskrift, utskrift


def test_make_typkontroll_godtar_en_import_med_andelsen_ts(tmp_path: Path) -> None:
    _forutsattningarna()
    _kopiera(tmp_path)
    for fil, text in IMPORT_MED_TS.items():
        skriv(tmp_path, fil, text)
    svar = _make(tmp_path, "typkontroll")
    assert svar.returncode == 0, svar.stdout + svar.stderr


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


# --- Vitests cache ligger i projektet, inte i de delade paketen (T174, R9 punkt 10) --------

GRONT_TEST = (
    'import { expect, test } from "vitest";\n\n'
    'test("ett och ett", () => {\n  expect(1 + 1).toBe(2);\n});\n'
)
# Vitest skriver resultaten i den ena cachen och de omvandlade modulerna i den andra.
CACHENS_FILER = ("results.json", "_metadata.json")
CACHERNA_I_PAKETEN = {".vite", ".vite-temp", ".vitest-cache"}


def _egen_katalog_med_paketen(kopia: Path) -> None:
    """Byter länken till `node_modules` mot en katalog med en länk per paket och utan cacher.
    Det som Vitest skriver i `node_modules` syns då i kopian, vad andra prov än skriver i repots."""
    paketen = kopia / "node_modules"
    paketen.unlink()
    paketen.mkdir()
    for paket in (REPOT / "node_modules").iterdir():
        if paket.name not in CACHERNA_I_PAKETEN:
            (paketen / paket.name).symlink_to(paket)


def _cachens_filer(kopia: Path) -> dict[str, list[str]]:
    """Var i kopian Vitest skrev varje fil i sina cacher. Länkarna till paketen följs inte."""
    return {
        namn: [str(fil.relative_to(kopia)) for fil in kopia.rglob(namn)] for namn in CACHENS_FILER
    }


def _ignoreras_av_git(sokvag: str) -> bool:
    svar = subprocess.run(["git", "check-ignore", "-q", sokvag], cwd=REPOT, check=False)
    return svar.returncode == 0


@pytest.fixture
def cachens_filer(tmp_path: Path) -> dict[str, list[str]]:
    """Cachens filer efter `make test` med ett grönt test i kopian."""
    _forutsattningarna()
    _kopiera(tmp_path)
    _egen_katalog_med_paketen(tmp_path)
    skriv(tmp_path, "tests/unit/gront.test.ts", GRONT_TEST)
    svar = _make(tmp_path, "test")
    assert svar.returncode == 0, svar.stdout + svar.stderr
    filerna = _cachens_filer(tmp_path)
    assert all(filerna.values()), f"Vitest skrev ingen cache: {filerna}"
    return filerna


def test_vitests_cache_ligger_i_projektet_och_ignoreras_av_git(
    cachens_filer: dict[str, list[str]],
) -> None:
    alla = [fil for filer in cachens_filer.values() for fil in filer]
    i_paketen = [fil for fil in alla if fil.startswith("node_modules/")]
    assert not i_paketen, f"Vitest skriver i de delade paketen: {i_paketen}"
    inte_ignorerade = [fil for fil in alla if not _ignoreras_av_git(fil)]
    assert not inte_ignorerade, f".gitignore saknar cachen: {inte_ignorerade}"


# --- Täckningen och kravmatrisen i `make check` (T048, R9 punkt 7) ---------------------

DOMANFILEN = "src/bibliotek/doman/tecken.ts"
DOMANEN = (
    "export function tecken(tal: number): string {\n"
    '  if (tal < 0) {\n    return "negativt";\n  }\n'
    '  return "positivt";\n}\n'
)
# Testet kör bara grenen för positiva tal, så grenen för negativa körs inte.
DOMANENS_TEST = (
    'import { expect, test } from "vitest";\n\n'
    'import { tecken } from "../../src/bibliotek/doman/tecken.js";\n\n'
    'test("tecknet for ett positivt tal", () => {\n'
    '  expect(tecken(1)).toBe("positivt");\n});\n'
)
FEL_MARKNING = (
    'import { expect, test } from "vitest";\n\n'
    "// scenario: 001 us1_s1\n"
    'test("us1_s2: sparar en lat", () => {\n  expect(1).toBe(1);\n});\n'
)


def _git(kopia: Path, *argument: str) -> None:
    """Git i kopian med en påhittad författare. Arkitekturgrinden läser ändringshistoriken."""
    namnet = ["-c", "user.name=Testaren", "-c", "user.email=testaren@example.invalid"]
    subprocess.run(["git", *namnet, *argument], cwd=kopia, capture_output=True, check=True)


def _projekt_med_filerna(kopia: Path, filerna: dict[str, str]) -> None:
    """Kopian med de formaterade filerna, incheckad i ett eget git-repo."""
    _forutsattningarna()
    _kopiera(kopia)
    for fil, text in filerna.items():
        skriv(kopia, fil, text)
        _formatera(kopia, fil)
    _git(kopia, "init", "-q")
    _git(kopia, "add", "-A")
    _git(kopia, "commit", "-q", "-m", "Det påhittade projektet")


def _projekt_med_okord_gren_i_domanen(kopia: Path) -> None:
    """Kopian med en domänfil vars ena gren inte körs. Arkitekturens baslinje får den nya
    kontexten och täckningens baslinje är 0 %, så att bara kravet på domänlagret kan fälla."""
    _projekt_med_filerna(kopia, {DOMANFILEN: DOMANEN, "tests/unit/tecken.test.ts": DOMANENS_TEST})
    baslinjen = _make(kopia, "arkitekturbaslinje")
    assert baslinjen.returncode == 0, baslinjen.stdout + baslinjen.stderr
    skriv(kopia, "config/tackning-baslinje.json", '{\n  "total": 0.0\n}\n')


def test_make_check_blir_rod_vid_en_okord_gren_i_domanlagret(tmp_path: Path) -> None:
    _projekt_med_okord_gren_i_domanen(tmp_path)
    svar = _make(tmp_path, "check")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert f"Kravet nås inte: {DOMANFILEN} har" in utskrift, utskrift


def test_make_check_blir_rod_nar_markningen_inte_stammer_med_namnet(tmp_path: Path) -> None:
    _projekt_med_filerna(tmp_path, {"tests/unit/spara.test.ts": FEL_MARKNING})
    svar = _make(tmp_path, "check")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert "stämmer inte med märkningen" in utskrift, utskrift


def test_installningen_har_avsnitten_tackning_och_kravmatris() -> None:
    installningen = json.loads((REPOT / "config/grindar.json").read_text(encoding="utf-8"))
    assert installningen["tackning"] == {
        "data": ".tackning",
        "nivaer": ["unit", "integration", "e2e"],
        "grindens_nivaer": ["unit", "integration"],
        "kallor": ["src"],
        "krav": [{"filer": "src/*/doman/", "grenar": 100}],
    }
    assert "scripts/adaptrar/typescript_tester.py" in installningen["kravmatris"]["tester"]
