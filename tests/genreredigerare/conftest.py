# SPDX-License-Identifier: GPL-2.0-or-later
"""Gemensamt för genreredigerarens prov (T211, R25 punkt 6 och 7).

Verktygets katalog läggs i sökvägen, och varje prov får en tillfällig hemkatalog och en egen logg,
så att inget prov läser eller skriver i användarens filer eller Google Drive.
"""

import sys
from pathlib import Path

import pytest

VERKTYGET = Path(__file__).resolve().parents[2] / "verktyg/genreredigerare"
sys.path.insert(0, str(VERKTYGET))

import genreredigerare
from genreljud import skapa_musiken


@pytest.fixture(autouse=True)
def hemmet(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Den tillfälliga hemkatalogen."""
    hem = tmp_path / "hem"
    hem.mkdir()
    monkeypatch.setenv("HOME", str(hem))
    return hem


@pytest.fixture(autouse=True)
def loggen(hemmet: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Verktygets logg. Sökvägen bestäms när modulen läses in och byts därför ut här."""
    fil = hemmet / "logg/andringar.jsonl"
    monkeypatch.setattr(genreredigerare, "LOGGEN", fil)
    return fil


@pytest.fixture
def musik(tmp_path: Path) -> Path:
    """En mapp med en påhittad låt per format och ID3-version."""
    mapp = tmp_path / "musik"
    skapa_musiken(mapp)
    return mapp
