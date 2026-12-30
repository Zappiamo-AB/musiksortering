"""Arkitekturkontrollen fångar brotten mot lagren, de publicerade modulerna och cyklerna, och
`make check` kör den och arkitekturgrinden (T006, R8 punkt 8, constitution IV).

Proven kör `make arkitektur` i en tillfällig kopia av projektet med ett påhittat `src/`. Kopian
har repots filer utom `tests/` och `src/`, och en symbolisk länk till repots `node_modules`, så
att inga paket hämtas under provet.

Strukturen (R8 punkt 8): `src/<kontext>/{doman,tillampning,adaptrar}/`, kontextens publicerade
modul `src/<kontext>/index.ts`, kompositionsroten `src/ingangar/` och det delade i
`src/gemensamt/`. `doman` och `src/gemensamt/` importerar inga av Nodes inbyggda moduler och inga
npm-paket (T033, #30). Importerna skrivs med `.js`, som `moduleResolution: nodenext` i
`tsconfig.json` kräver.

Proven förutsätter:

- att `make install` har körts med dependency-cruiser i `package.json` (T008),
- målet `make arkitektur`, som fallerar med en slutkod skild från 0 och nämner filen med
  brottet när reglerna i `.dependency-cruiser.cjs` bryts, och som är grönt när `src/` saknas
  (T009),
- att `make formatkontroll` också kontrollerar formateringen av `.dependency-cruiser.cjs`,
- att `check` kör `arkitektur` och `arkitekturgrind` (T011),
- och `.dependency-cruiser.cjs` bland `skyddat.filer` i `agent/projekt.json` (T011).
"""

from __future__ import annotations

import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOT / "scripts"))
sys.path.insert(0, str(REPOT / "tests/hjalp"))

import agentskydd
from projektkopia import kopiera_projektet, lanka_paketen

# Sekunder. dependency-cruiser på några få filer tar en bråkdel av det.
KONTROLLENS_GRANS = 120

# Ett påhittat projekt utan brott. Varje lager beror bara inåt, kontexterna talar via
# `index.ts`, alla får använda det delade och kompositionsroten får bero på allt.
UTAN_BROTT = {
    "src/gemensamt/index.ts": "export const ettId = (text: string): string => text.trim();\n",
    "src/bibliotek/doman/spar.ts": (
        'import { ettId } from "../../gemensamt/index.js";\n\n'
        "export interface Spar {\n  readonly id: string;\n}\n\n"
        "export const ettSpar = (id: string): Spar => ({ id: ettId(id) });\n"
    ),
    "src/bibliotek/tillampning/lager.ts": (
        'import type { Spar } from "../doman/spar.js";\n\n'
        "export interface Lager {\n  spara(spar: Spar): void;\n}\n"
    ),
    "src/bibliotek/tillampning/lagg-till.ts": (
        'import { ettSpar } from "../doman/spar.js";\n'
        'import type { Lager } from "./lager.js";\n\n'
        "export const laggTill = (lager: Lager, id: string): void => {\n"
        "  lager.spara(ettSpar(id));\n};\n"
    ),
    "src/bibliotek/adaptrar/minneslager.ts": (
        'import type { Spar } from "../doman/spar.js";\n'
        'import type { Lager } from "../tillampning/lager.js";\n\n'
        "export const ettMinneslager = (): Lager & { readonly spar: Spar[] } => {\n"
        "  const spar: Spar[] = [];\n"
        "  return { spar, spara: (nytt) => spar.push(nytt) };\n};\n"
    ),
    "src/bibliotek/index.ts": (
        'export { laggTill } from "./tillampning/lagg-till.js";\n'
        'export type { Lager } from "./tillampning/lager.js";\n'
    ),
    "src/spellistor/doman/spellista.ts": (
        "export interface Spellista {\n  readonly spar: readonly string[];\n}\n"
    ),
    "src/spellistor/tillampning/skapa.ts": (
        'import { laggTill, type Lager } from "../../bibliotek/index.js";\n'
        'import type { Spellista } from "../doman/spellista.js";\n\n'
        "export const skapa = (lager: Lager, spar: string[]): Spellista => {\n"
        "  spar.forEach((id) => {\n    laggTill(lager, id);\n  });\n"
        "  return { spar };\n};\n"
    ),
    "src/spellistor/index.ts": 'export { skapa } from "./tillampning/skapa.js";\n',
    "src/ingangar/main.ts": (
        'import { ettMinneslager } from "../bibliotek/adaptrar/minneslager.js";\n'
        'import { skapa } from "../spellistor/index.js";\n\n'
        'skapa(ettMinneslager(), ["ett"]);\n'
    ),
}


Fil = tuple[str, str]


def _fil(sokvag: str, *rader: str) -> Fil:
    """En TypeScript-fil i projektet: sökvägen och raderna."""
    return (sokvag, "\n".join(rader) + "\n")


@dataclass(frozen=True)
class Brott:
    """Filerna som läggs till i projektet utan brott. Brottet står i den första."""

    filer: tuple[Fil, ...]

    @property
    def fil(self) -> str:
        return self.filer[0][0]


def _brott(*filer: Fil) -> Brott:
    return Brott(filer)


DOMAN_IMPORTERAR_TILLAMPNING = _brott(
    _fil(
        "src/bibliotek/doman/regel.ts",
        'import { laggTill } from "../tillampning/lagg-till.js";',
        "export const regel = laggTill;",
    )
)
DOMAN_IMPORTERAR_ADAPTRAR = _brott(
    _fil(
        "src/bibliotek/doman/regel.ts",
        'import { ettMinneslager } from "../adaptrar/minneslager.js";',
        "export const regel = ettMinneslager;",
    )
)
TILLAMPNING_IMPORTERAR_ADAPTRAR = _brott(
    _fil(
        "src/bibliotek/tillampning/starta.ts",
        'import { ettMinneslager } from "../adaptrar/minneslager.js";',
        "export const starta = ettMinneslager;",
    )
)
INRE_LAGER_I_EN_ANNAN_KONTEXT = _brott(
    _fil(
        "src/spellistor/tillampning/forsta.ts",
        'import { ettSpar } from "../../bibliotek/doman/spar.js";',
        'export const forsta = ettSpar("ett");',
    )
)
DOMAN_IMPORTERAR_EN_ANNAN_KONTEXT = _brott(
    _fil(
        "src/spellistor/doman/regel.ts",
        'import { laggTill } from "../../bibliotek/index.js";',
        "export const regel = laggTill;",
    )
)
ORDNING = _fil(
    "src/spellistor/doman/ordning.ts",
    'import { vand } from "./vand.js";',
    "export type Ordning = number;",
    "export const ordning = (): Ordning => vand() + 1;",
)
CYKEL = _brott(
    ORDNING,
    _fil(
        "src/spellistor/doman/vand.ts",
        'import { ordning } from "./ordning.js";',
        "export const vand = (): number => ordning() - 1;",
    ),
)

# Brott som bara är typimporter räknas inte (ägarens beslut 2026-12-23, R8 punkt 8).
TYPIMPORT_FRAN_ADAPTRAR = _brott(
    _fil(
        "src/bibliotek/doman/regel.ts",
        'import type { ettMinneslager } from "../adaptrar/minneslager.js";',
        "export type Regel = typeof ettMinneslager;",
    )
)
TYPIMPORT_FRAN_EN_ANNAN_KONTEXT = _brott(
    _fil(
        "src/spellistor/doman/regel.ts",
        'import type { Lager } from "../../bibliotek/index.js";',
        "export type Regel = Lager;",
    )
)
INSTALLNINGAR = _fil(
    "src/ingangar/installningar.ts",
    "export interface Installningar {",
    "  readonly katalog: string;",
    "}",
    'export const installningar: Installningar = { katalog: "musik" };',
)
KONTEXT_IMPORTERAR_KOMPOSITIONSROTEN = _brott(
    _fil(
        "src/bibliotek/tillampning/starta.ts",
        'import { installningar } from "../../ingangar/installningar.js";',
        "export const katalog = installningar.katalog;",
    ),
    INSTALLNINGAR,
)
TYPIMPORT_FRAN_KOMPOSITIONSROTEN = _brott(
    _fil(
        "src/bibliotek/tillampning/starta.ts",
        'import type { Installningar } from "../../ingangar/installningar.js";',
        "export type Starta = Installningar;",
    ),
    INSTALLNINGAR,
)
CYKEL_GENOM_EN_TYPIMPORT = _brott(
    _fil(
        "src/spellistor/doman/vand.ts",
        'import type { Ordning } from "./ordning.js";',
        "export const vand = (): Ordning => 1;",
    ),
    ORDNING,
)

# Adaptrarna importerar bara kontextens egna doman, tillampning och adaptrar och
# src/gemensamt/index.ts (ägarens beslut 2026-12-23, R8 punkt 8, #29).
ADAPTRAR_IMPORTERAR_EN_ANNAN_KONTEXTS_PUBLICERADE_MODUL = _brott(
    _fil(
        "src/spellistor/adaptrar/bibliotekslager.ts",
        'import { laggTill } from "../../bibliotek/index.js";',
        "export const lagg = laggTill;",
    )
)
ADAPTRAR_IMPORTERAR_ETT_INRE_LAGER_I_EN_ANNAN_KONTEXT = _brott(
    _fil(
        "src/spellistor/adaptrar/bibliotekslager.ts",
        'import { ettSpar } from "../../bibliotek/doman/spar.js";',
        "export const spar = ettSpar;",
    )
)
ADAPTRAR_IMPORTERAR_EGEN_DOMAN = _brott(
    _fil(
        "src/bibliotek/adaptrar/fillager.ts",
        'import { ettSpar } from "../doman/spar.js";',
        "export const spar = ettSpar;",
    )
)
ADAPTRAR_IMPORTERAR_EGEN_TILLAMPNING = _brott(
    _fil(
        "src/bibliotek/adaptrar/fillager.ts",
        'import { laggTill } from "../tillampning/lagg-till.js";',
        "export const lagg = laggTill;",
    )
)
ADAPTRAR_IMPORTERAR_EGNA_ADAPTRAR = _brott(
    _fil(
        "src/bibliotek/adaptrar/fillager.ts",
        'import { ettMinneslager } from "./minneslager.js";',
        "export const lager = ettMinneslager;",
    )
)
ADAPTRAR_IMPORTERAR_GEMENSAMT = _brott(
    _fil(
        "src/bibliotek/adaptrar/fillager.ts",
        'import { ettId } from "../../gemensamt/index.js";',
        "export const id = ettId;",
    )
)
ADAPTRAR_IMPORTERAR_ETT_NPM_PAKET = _brott(
    _fil(
        "src/bibliotek/adaptrar/fillager.ts",
        'import { Command } from "commander";',
        "export const kommando = new Command();",
    )
)
TYPIMPORT_I_ADAPTRAR_FRAN_EN_ANNAN_KONTEXT = _brott(
    _fil(
        "src/spellistor/adaptrar/bibliotekslager.ts",
        'import type { Lager } from "../../bibliotek/index.js";',
        "export type Bibliotekslager = Lager;",
    )
)
# Kompositionsroten omfattas inte av lagren, också när en katalog där heter adaptrar.
KOMPOSITIONSROTENS_ADAPTRAR_IMPORTERAR_KONTEXTERNA = _brott(
    _fil(
        "src/ingangar/adaptrar/koppla.ts",
        'import { ettMinneslager } from "../../bibliotek/adaptrar/minneslager.js";',
        'import { laggTill } from "../../bibliotek/index.js";',
        'import { skapa } from "../../spellistor/index.js";',
        "export const koppla = { ettMinneslager, laggTill, skapa };",
    )
)
# Kompositionsroten har inga lager, inte heller i kataloger som heter doman eller tillampning
# (ägarens beslut 2026-12-24, R8 punkt 8, #37).
KOMPOSITIONSROTENS_DOMAN_IMPORTERAR_EN_KONTEXTS_PUBLICERADE_MODUL = _brott(
    _fil(
        "src/ingangar/doman/koppla.ts",
        'import { laggTill } from "../../bibliotek/index.js";',
        "export const lagg = laggTill;",
    )
)
KOMPOSITIONSROTENS_TILLAMPNING_IMPORTERAR_KOMPOSITIONSROTENS_ADAPTRAR = _brott(
    _fil(
        "src/ingangar/tillampning/starta.ts",
        'import { lager } from "../adaptrar/lager.js";',
        "export const starta = lager;",
    ),
    _fil(
        "src/ingangar/adaptrar/lager.ts",
        'import { ettMinneslager } from "../../bibliotek/adaptrar/minneslager.js";',
        "export const lager = ettMinneslager();",
    ),
)

# doman och src/gemensamt/ importerar inga moduler utanför src/: inga av Nodes inbyggda moduler,
# med eller utan `node:`, och inga npm-paket (ägarens beslut 2026-12-24, R8 punkt 8, #30).
# Importerna i den ordningen: inbyggd med `node:`, inbyggd utan `node:` och ett npm-paket.
IMPORTER_UTANFOR_SRC = (
    ('import { readFileSync } from "node:fs";', "export const las = readFileSync;"),
    ('import { readFileSync } from "fs";', "export const las = readFileSync;"),
    ('import { Command } from "commander";', "export const kommando = new Command();"),
)
TYPIMPORT_UTANFOR_SRC = ('import type { Stats } from "node:fs";', "export type Status = Stats;")


def _importer_utanfor_src(sokvag: str) -> list[Brott]:
    return [_brott(_fil(sokvag, *rader)) for rader in IMPORTER_UTANFOR_SRC]


def _id(sokvag: str) -> list[str]:
    return [f"{sokvag} importerar {namn}" for namn in ("node:fs", "fs", "ett npm-paket")]


DOMAN_UTANFOR_SRC = "src/bibliotek/doman/las.ts"
GEMENSAMT_UTANFOR_SRC = "src/gemensamt/las.ts"
TILLAMPNING_UTANFOR_SRC = "src/bibliotek/tillampning/las.ts"
ADAPTRAR_UTANFOR_SRC = "src/bibliotek/adaptrar/las.ts"


def _kopiera(kopia: Path) -> None:
    kopiera_projektet(kopia, utom=("tests/", "src/", "node_modules/"))
    lanka_paketen(kopia)


def _projekt_utan_brott(kopia: Path) -> None:
    _kopiera(kopia)
    for fil, text in UTAN_BROTT.items():
        skriv(kopia, fil, text)


def _projekt_med(kopia: Path, brott: Brott) -> None:
    _projekt_utan_brott(kopia)
    for fil, text in brott.filer:
        skriv(kopia, fil, text)


def _make(katalog: Path, *argument: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["make", *argument],
        cwd=katalog,
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        check=False,
        timeout=KONTROLLENS_GRANS,
    )


def _brutna_regler(utskrift: str) -> set[str]:
    """Reglernas namn i raderna `error <regel>: <fil>` från dependency-cruiser."""
    return set(re.findall(r"^\s*error ([^\s:]+):", utskrift, re.MULTILINE))


@pytest.mark.parametrize(
    ("brott", "regel"),
    [
        pytest.param(
            DOMAN_IMPORTERAR_TILLAMPNING,
            "doman-beror-bara-pa-egen-doman-och-gemensamt",
            id="doman importerar tillampning",
        ),
        pytest.param(
            DOMAN_IMPORTERAR_ADAPTRAR,
            "doman-beror-bara-pa-egen-doman-och-gemensamt",
            id="doman importerar adaptrar",
        ),
        pytest.param(
            TILLAMPNING_IMPORTERAR_ADAPTRAR,
            "tillampning-beror-inte-pa-adaptrar",
            id="tillampning importerar adaptrar",
        ),
        pytest.param(
            INRE_LAGER_I_EN_ANNAN_KONTEXT,
            "bara-publicerade-moduler",
            id="inre lager i en annan kontext",
        ),
        pytest.param(
            DOMAN_IMPORTERAR_EN_ANNAN_KONTEXT,
            "doman-beror-bara-pa-egen-doman-och-gemensamt",
            id="doman importerar en annan kontext",
        ),
        pytest.param(CYKEL, "inga-cykler", id="cykel"),
    ],
)
def test_make_arkitektur_blir_rod_vid_brottet(tmp_path: Path, brott: Brott, regel: str) -> None:
    """Regeln för brottet, och ingen annan, fäller filen."""
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert _brutna_regler(utskrift) == {regel}, utskrift
    assert brott.fil in utskrift, utskrift


@pytest.mark.parametrize(
    "brott",
    [
        pytest.param(
            ADAPTRAR_IMPORTERAR_EN_ANNAN_KONTEXTS_PUBLICERADE_MODUL,
            id="adaptrar importerar en annan kontexts publicerade modul",
        ),
        pytest.param(
            ADAPTRAR_IMPORTERAR_ETT_INRE_LAGER_I_EN_ANNAN_KONTEXT,
            id="adaptrar importerar ett inre lager i en annan kontext",
        ),
    ],
)
def test_make_arkitektur_blir_rod_nar_adaptrar_importerar_en_annan_kontext(
    tmp_path: Path, brott: Brott
) -> None:
    """Regeln `adaptrar-beror-bara-pa-egen-kontext-och-gemensamt` fäller brottet (T020)."""
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert "adaptrar-beror-bara-pa-egen-kontext-och-gemensamt" in utskrift, utskrift
    assert brott.fil in utskrift, utskrift


@pytest.mark.parametrize(
    "brott",
    [
        pytest.param(_brott(), id="utan brott"),
        pytest.param(TYPIMPORT_FRAN_ADAPTRAR, id="doman importerar en typ ur adaptrar"),
        pytest.param(
            TYPIMPORT_FRAN_EN_ANNAN_KONTEXT, id="doman importerar en typ ur en annan kontext"
        ),
        pytest.param(CYKEL_GENOM_EN_TYPIMPORT, id="cykel genom en typimport"),
        pytest.param(
            TYPIMPORT_FRAN_KOMPOSITIONSROTEN, id="kontext importerar en typ ur kompositionsroten"
        ),
    ],
)
def test_make_arkitektur_ar_gron_utan_brott_och_nar_brottet_bara_ar_en_typimport(
    tmp_path: Path, brott: Brott
) -> None:
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    assert svar.returncode == 0, svar.stdout + svar.stderr


@pytest.mark.parametrize(
    "brott",
    [
        pytest.param(ADAPTRAR_IMPORTERAR_EGEN_DOMAN, id="adaptrar importerar egen doman"),
        pytest.param(
            ADAPTRAR_IMPORTERAR_EGEN_TILLAMPNING, id="adaptrar importerar egen tillampning"
        ),
        pytest.param(ADAPTRAR_IMPORTERAR_EGNA_ADAPTRAR, id="adaptrar importerar egna adaptrar"),
        pytest.param(ADAPTRAR_IMPORTERAR_GEMENSAMT, id="adaptrar importerar gemensamt"),
        pytest.param(ADAPTRAR_IMPORTERAR_ETT_NPM_PAKET, id="adaptrar importerar ett npm-paket"),
        pytest.param(
            TYPIMPORT_I_ADAPTRAR_FRAN_EN_ANNAN_KONTEXT,
            id="adaptrar importerar en typ ur en annan kontext",
        ),
        pytest.param(
            KOMPOSITIONSROTENS_ADAPTRAR_IMPORTERAR_KONTEXTERNA,
            id="kompositionsrotens adaptrar importerar kontexterna",
        ),
    ],
)
def test_make_arkitektur_ar_gron_nar_adaptrar_importerar_det_de_far(
    tmp_path: Path, brott: Brott
) -> None:
    """Regeln `adaptrar-beror-bara-pa-egen-kontext-och-gemensamt` släpper importen (T020)."""
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    assert svar.returncode == 0, svar.stdout + svar.stderr


@pytest.mark.parametrize(
    "brott",
    [
        pytest.param(
            KOMPOSITIONSROTENS_DOMAN_IMPORTERAR_EN_KONTEXTS_PUBLICERADE_MODUL,
            id="kompositionsrotens doman importerar en kontexts publicerade modul",
        ),
        pytest.param(
            KOMPOSITIONSROTENS_TILLAMPNING_IMPORTERAR_KOMPOSITIONSROTENS_ADAPTRAR,
            id="kompositionsrotens tillampning importerar kompositionsrotens adaptrar",
        ),
    ],
)
def test_make_arkitektur_ar_gron_nar_kompositionsrotens_kataloger_heter_som_lagren(
    tmp_path: Path, brott: Brott
) -> None:
    """Lagerreglerna gäller inte i kompositionsroten `src/ingangar/` (T025, #37)."""
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    assert svar.returncode == 0, svar.stdout + svar.stderr


@pytest.mark.parametrize(
    "brott",
    _importer_utanfor_src(DOMAN_UTANFOR_SRC) + _importer_utanfor_src(GEMENSAMT_UTANFOR_SRC),
    ids=_id("doman") + _id("gemensamt"),
)
def test_make_arkitektur_blir_rod_nar_doman_eller_gemensamt_importerar_utanfor_src(
    tmp_path: Path, brott: Brott
) -> None:
    """Nodes inbyggda moduler och npm-paketen är förbjudna i `doman` och `gemensamt` (T033)."""
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert "doman-och-gemensamt-importerar-inget-utanfor-src" in utskrift, utskrift
    assert brott.fil in utskrift, utskrift


@pytest.mark.parametrize(
    "brott",
    [
        *_importer_utanfor_src(TILLAMPNING_UTANFOR_SRC),
        *_importer_utanfor_src(ADAPTRAR_UTANFOR_SRC),
        _brott(_fil(DOMAN_UTANFOR_SRC, *TYPIMPORT_UTANFOR_SRC)),
        _brott(_fil(GEMENSAMT_UTANFOR_SRC, *TYPIMPORT_UTANFOR_SRC)),
    ],
    ids=[
        *_id("tillampning"),
        *_id("adaptrar"),
        "doman importerar en typ ur node:fs",
        "gemensamt importerar en typ ur node:fs",
    ],
)
def test_make_arkitektur_ar_gron_for_samma_importer_utanfor_doman_och_gemensamt(
    tmp_path: Path, brott: Brott
) -> None:
    """Tillämpningen och adaptrarna får importera dem, och typimporter räknas inte (T033)."""
    _projekt_med(tmp_path, brott)
    svar = _make(tmp_path, "arkitektur")
    assert svar.returncode == 0, svar.stdout + svar.stderr


def test_make_arkitektur_blir_rod_nar_en_kontext_importerar_kompositionsroten(
    tmp_path: Path,
) -> None:
    """Regeln `ingen-beror-pa-kompositionsroten` i `.dependency-cruiser.cjs` fäller brottet."""
    _projekt_med(tmp_path, KONTEXT_IMPORTERAR_KOMPOSITIONSROTEN)
    svar = _make(tmp_path, "arkitektur")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert "ingen-beror-pa-kompositionsroten" in utskrift, utskrift
    assert KONTEXT_IMPORTERAR_KOMPOSITIONSROTEN.fil in utskrift, utskrift


def test_make_arkitektur_ar_gron_nar_src_saknas(tmp_path: Path) -> None:
    _kopiera(tmp_path)
    svar = _make(tmp_path, "arkitektur")
    assert svar.returncode == 0, svar.stdout + svar.stderr


def _reglerna_med_ett_formatfel(kopia: Path) -> None:
    """Reglerna i kopian, med ett fel som bara Prettier hittar: för många mellanslag."""
    reglerna = kopia / ".dependency-cruiser.cjs"
    text = reglerna.read_text(encoding="utf-8")
    assert "module.exports = {" in text, "reglerna har ändrat form, provet måste ses över"
    reglerna.write_text(text.replace("module.exports = {", "module.exports   =   {"), "utf-8")


def test_make_formatkontroll_omfattar_reglerna(tmp_path: Path) -> None:
    _kopiera(tmp_path)
    _reglerna_med_ett_formatfel(tmp_path)
    svar = _make(tmp_path, "formatkontroll")
    utskrift = svar.stdout + svar.stderr
    assert svar.returncode != 0, utskrift
    assert ".dependency-cruiser.cjs" in utskrift, utskrift


def _kommandona(*mal: str) -> list[str]:
    """Raderna som `make -n` skulle köra för målen, utan att köra dem."""
    svar = _make(REPOT, "-n", *mal)
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return [rad for rad in svar.stdout.splitlines() if rad.strip()]


@pytest.mark.parametrize("mal", ["arkitektur", "arkitekturgrind"])
def test_make_check_kor_malet(mal: str) -> None:
    kommandona_i_check = _kommandona("check", "PYTHONPROV=nej")
    for kommando in _kommandona(mal):
        assert kommando in kommandona_i_check, kommando


def test_agentskyddet_nekar_en_autonom_session_att_skriva_reglerna(tmp_path: Path) -> None:
    """Med projektets egen `agent/projekt.json`, inte exempelprojektet i test_agentskydd."""
    session = agentskydd.Session(projekt=tmp_path, katalog=tmp_path, tiden_ar_slut=False)
    anrop = {"tool_name": "Write", "tool_input": {"file_path": ".dependency-cruiser.cjs"}}
    skal = agentskydd.skal_att_neka_anrop(anrop, session)
    assert skal is not None
    assert "fråga ägaren" in skal
