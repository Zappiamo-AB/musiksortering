"""En autonom session når providerns värdar för `tofu init` (T057, R13 punkt 7).

`tofu init` hämtar providern från `registry.opentofu.org` och `github.com`, som skickar vidare
till `release-assets.githubusercontent.com`. `github.com` släpper `scripts/agentprofil.py` redan
fram. De två andra ska stå i `natverk.vardar` i `agent/projekt.json`, så att `make check` kan
bli grön i en autonom session.
"""

import json
from pathlib import Path

import pytest

REPOT = Path(__file__).resolve().parents[2]


def _projektets_vardar() -> list[str]:
    projekt = json.loads((REPOT / "agent/projekt.json").read_text(encoding="utf-8"))
    return projekt.get("natverk", {}).get("vardar", [])


@pytest.mark.parametrize("vard", ["registry.opentofu.org", "release-assets.githubusercontent.com"])
def test_agentens_natverk_slapper_fram_providerns_vard(vard: str) -> None:
    assert vard in _projektets_vardar(), f"{vard} saknas i natverk.vardar i agent/projekt.json"
