"""TypeScript-adaptern till kravmatrisen: Vitest-testerna med märkningar (T046, R9 punkt 7,
docs/grindar.md avsnittet *Formaten*).

Adaptern läser `tests/**/*.test.ts` som text, med bara standardbiblioteket. Ett test hör till ett
acceptansscenario när raden direkt ovanför `test(…)` eller `it(…)` är kommentaren
`// scenario: 001 us1_s1`. Testets namn är strängen i `test(…)` eller `it(…)`, utan omgivande
`describe(…)`. Proven kör adaptern i projektets rot, som grindarna kör kommandot i
`kravmatris.tester`.

    python3 scripts/adaptrar/typescript_tester.py
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest
from grindprojekt import ADAPTRARNA, skriv

ADAPTERN = "typescript_tester.py"

SPARA = """import { describe, expect, it, test } from "vitest";

// scenario: 001 us1_s1
test("us1_s1: sparar en lat", () => {
  expect(1).toBe(1);
});

test("raknar langden", () => {
  expect(1).toBe(1);
});

describe("Spellistan", () => {
  // scenario: 001 us1_s2
  it('us1_s2: lagger till en lat', () => {
    expect(1).toBe(1);
  });
});
"""

LAGRET = """import { expect, test } from "vitest";

// scenario: 002 us3_s1
test("us3_s1: laser lagret", () => {
  expect(1).toBe(1);
});
"""

REGLER = """import { expect, it } from "vitest";

it("regeln galler", () => {
  expect(1).toBe(1);
});
"""

STODET = """// scenario: 001 us9_s9
test("us9_s9: ligger inte i en testfil", () => {});
"""

KOMMENTAREN_FOLJS_AV_DESCRIBE = """import { describe, expect, test } from "vitest";

// scenario: 001 us1_s1
describe("Spellistan", () => {
  test("us1_s1: sparar en lat", () => {
    expect(1).toBe(1);
  });
});
"""

KOMMENTAREN_FOLJS_AV_KOD = """import { expect, test } from "vitest";

// scenario: 001 us1_s1
const tal = 1;

test("us1_s1: sparar en lat", () => {
  expect(tal).toBe(1);
});
"""

NAMNET_AR_EN_TEMPLATE_STRANG = """import { expect, test } from "vitest";

const lat = "en lat";

// scenario: 001 us1_s1
test(`us1_s1: sparar ${lat}`, () => {
  expect(lat).toBe("en lat");
});
"""

NAMNET_AVSLUTAS_ALDRIG = """import { expect, test } from "vitest";

// scenario: 001 us1_s1
test("us1_s1: sparar en lat, () => {
  expect(1).toBe(1);
});
"""

MARKNINGEN_PA_SISTA_RADEN = """import { expect, test } from "vitest";

test("raknar langden", () => {
  expect(1).toBe(1);
});

// scenario: 001 us1_s1"""


def _kor(rot: Path) -> subprocess.CompletedProcess[str]:
    """Kör adaptern i roten, som grindarna kör kommandot i `kravmatris.tester`."""
    assert (ADAPTRARNA / ADAPTERN).is_file(), f"{ADAPTERN} saknas (T049)"
    return subprocess.run(
        [sys.executable, str(ADAPTRARNA / ADAPTERN)],
        cwd=rot,
        capture_output=True,
        text=True,
        check=False,
    )


def _testerna(rot: Path) -> dict[str, Any]:
    resultat = _kor(rot)
    assert resultat.returncode == 0, resultat.stderr
    data: dict[str, Any] = json.loads(resultat.stdout)
    return data


def _utan_id(test: dict[str, Any]) -> dict[str, Any]:
    """Nivån, namnet och märkningarna. Id:t prövas för sig i `test_id_ar_filen_och_namnet`."""
    return {"niva": test["niva"], "namn": test["namn"], "markningar": test["markningar"]}


def _projektet(rot: Path) -> None:
    skriv(rot, "tests/unit/spara.test.ts", SPARA)
    skriv(rot, "tests/unit/doman/regler.test.ts", REGLER)
    skriv(rot, "tests/integration/lagret.test.ts", LAGRET)
    skriv(rot, "tests/unit/stod.ts", STODET)


def test_testerna_med_niva_namn_och_markningar(tmp_path: Path) -> None:
    _projektet(tmp_path)
    data = _testerna(tmp_path)
    assert data["fel"] == []
    assert sorted((_utan_id(test) for test in data["tester"]), key=lambda t: t["namn"]) == [
        {"niva": "unit", "namn": "raknar langden", "markningar": []},
        {"niva": "unit", "namn": "regeln galler", "markningar": []},
        {"niva": "unit", "namn": "us1_s1: sparar en lat", "markningar": [["001", "us1_s1"]]},
        {"niva": "unit", "namn": "us1_s2: lagger till en lat", "markningar": [["001", "us1_s2"]]},
        {"niva": "integration", "namn": "us3_s1: laser lagret", "markningar": [["002", "us3_s1"]]},
    ]


def test_id_ar_filen_och_namnet(tmp_path: Path) -> None:
    """Formatet i docs/grindar.md: `tests/unit/spara.test.ts::us1_s1: sparar en lat`."""
    _projektet(tmp_path)
    assert sorted(test["id"] for test in _testerna(tmp_path)["tester"]) == [
        "tests/integration/lagret.test.ts::us3_s1: laser lagret",
        "tests/unit/doman/regler.test.ts::regeln galler",
        "tests/unit/spara.test.ts::raknar langden",
        "tests/unit/spara.test.ts::us1_s1: sparar en lat",
        "tests/unit/spara.test.ts::us1_s2: lagger till en lat",
    ]


@pytest.mark.parametrize(
    "texten",
    [
        pytest.param(KOMMENTAREN_FOLJS_AV_DESCRIBE, id="kommentaren foljs av describe"),
        pytest.param(KOMMENTAREN_FOLJS_AV_KOD, id="kommentaren foljs av annan kod"),
        pytest.param(NAMNET_AR_EN_TEMPLATE_STRANG, id="markt namn ar en template-strang"),
        pytest.param(NAMNET_AVSLUTAS_ALDRIG, id="markt namn avslutas aldrig"),
        pytest.param(MARKNINGEN_PA_SISTA_RADEN, id="markningen star pa sista raden"),
    ],
)
def test_filen_star_bland_felen(tmp_path: Path, texten: str) -> None:
    skriv(tmp_path, "tests/unit/spara.test.ts", texten)
    assert _testerna(tmp_path)["fel"] == ["tests/unit/spara.test.ts"]
