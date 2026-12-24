"""`.codescene/custom-quality-gates.json` har grindarna i R12 punkt 2 för alla sökvägar (T041, R12).

CodeScene läser filen från grenen som granskas. Filen har nycklarna `usage` och `rule_sets`.
Varje regel i `rule_sets` har ett sökvägsfilter `matching_content_path` (glob) och
`quality_gates`. Den första regeln som matchar en sökväg gäller, och matchar ingen regel stängs
alla grindar av. Regeln som fångar alla sökvägar skrivs `**/*` i CodeScenes guide för
PR-integrationen.

Proven läser filen som den ligger i repot. De visar att den sista regeln fångar alla sökvägar
med grindarna i R12 punkt 2, och att ingen regel före den har andra grindar, så att samma
grindar gäller vilken regel som än matchar först.
"""

import json
from pathlib import Path
from typing import Any

REPOT = Path(__file__).resolve().parents[2]
GRINDFILEN = REPOT / ".codescene" / "custom-quality-gates.json"
ALLA_SOKVAGAR = "**/*"

# R12 punkt 2, tabellen över grindar.
GRINDARNA = {
    "critical_health_rules": True,
    "new_code_health": True,
    "hotspot_decline": True,
    "advisory_health_rules": False,
    "refactoring_goals": False,
    "supervise_goals": False,
    "codeowners_for_critical_code": False,
}


def _grindfilen() -> Any:
    """Grindfilen tolkad som JSON."""
    return json.loads(GRINDFILEN.read_text(encoding="utf-8"))


def _reglerna() -> list[dict[str, Any]]:
    """Reglerna i grindfilen, i den ordning CodeScene prövar dem."""
    return _grindfilen()["rule_sets"]


def test_grindfilen_ar_giltig_json_med_usage_och_en_lista_av_regler() -> None:
    grindfilen = _grindfilen()
    assert isinstance(grindfilen["usage"], str)
    assert isinstance(grindfilen["rule_sets"], list)
    assert grindfilen["rule_sets"], "rule_sets är tom, och då stängs alla grindar av"


def test_sista_regeln_fangar_alla_sokvagar_med_grindarna_i_r12() -> None:
    sista = _reglerna()[-1]
    assert sista["matching_content_path"] == ALLA_SOKVAGAR
    assert sista["quality_gates"] == GRINDARNA


def test_ingen_regel_har_andra_grindar_an_r12() -> None:
    avvikande = [r for r in _reglerna() if r.get("quality_gates") != GRINDARNA]
    assert avvikande == []
