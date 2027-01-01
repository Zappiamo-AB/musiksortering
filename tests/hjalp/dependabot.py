"""Läser bevakningarna i `.github/dependabot.yml`."""

from pathlib import Path
from typing import Any

import yaml

INSTALLNINGEN = Path(__file__).resolve().parents[2] / ".github/dependabot.yml"


def ekosystemet(namnet: str) -> dict[str, Any]:
    """Den enda bevakningen av ekosystemet."""
    bevakningarna = yaml.safe_load(INSTALLNINGEN.read_text(encoding="utf-8"))["updates"]
    traffar = [b for b in bevakningarna if b["package-ecosystem"] == namnet]
    assert len(traffar) == 1, f"dependabot.yml har {len(traffar)} bevakningar av {namnet}"
    return traffar[0]


def undantaget_for_alla(bevakningen: dict[str, Any]) -> list[dict[str, Any]]:
    """Undantagen som gäller alla paket. npm har också ett eget för typescript."""
    return [u for u in bevakningen.get("ignore", []) if u["dependency-name"] == "*"]
