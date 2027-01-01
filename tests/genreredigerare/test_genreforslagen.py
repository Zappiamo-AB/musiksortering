# SPDX-License-Identifier: GPL-2.0-or-later
"""Gissningen av DJ-taggen ur de sorterade låtarna och de tidigare bytena (T211, R25 punkt 7)."""

from collections import Counter
from pathlib import Path
from typing import Any

import pytest
from genregissning import Gissare, tidigare_byten
from genreredigerare import ARTIST, GENRE, TITEL, Lat

HOUSE, ROCK = "1 HOUSE ELECTRO", "2 RADIO ROCK"


def _lat(namn: str, genre: str, artist: str, **ovrigt: Any) -> Lat:
    titel = ovrigt.pop("titel", "Natt")
    varden = {GENRE: [genre] if genre else [], TITEL: [titel], ARTIST: [artist]}
    return Lat(Path(namn), varden, **({"langd": 200} | ovrigt))


SORTERADE = [
    *(_lat(f"h{n}", HOUSE, "Ture Turbot", langd=400, bpm="128") for n in range(4)),
    *(_lat(f"r{n}", ROCK, "Stig Spigg", bpm="90", ar="1985") for n in range(4)),
]
EN_HOUSE_TILL = _lat("h9", HOUSE, "B")
OKAND = _lat("x", "Dance", "Okänd", langd=0)


@pytest.mark.parametrize(
    ("laten", "genren"),
    [
        pytest.param(
            _lat("x", "Electronica", "Ture Turbot, Ny Artist", langd=200), HOUSE, id="artisten"
        ),
        pytest.param(
            _lat("x", "Dance", "Okänd", titel="Dag (Stig Spigg Remix)", langd=400),
            ROCK,
            id="remixaren i titeln",
        ),
        pytest.param(_lat("x", "", "Stig Spigg", langd=400), ROCK, id="utan genre"),
    ],
)
def test_artisten_avgor_forslaget_nar_langden_pekar_pa_den_andra_genren(
    laten: Lat, genren: str
) -> None:
    assert Gissare(SORTERADE, {}).forslag([laten])[0] == genren


@pytest.mark.parametrize(
    ("sorterade", "laten"),
    [
        pytest.param(SORTERADE, _lat("x", ROCK, "Ture Turbot"), id="genren finns i Sorterat"),
        pytest.param([], _lat("x", "Dance", "A"), id="Sorterat ar tomt"),
    ],
)
def test_inget_forslag(sorterade: list[Lat], laten: Lat) -> None:
    assert Gissare(sorterade, {}).forslag([laten]) == []


def test_loggen_raknar_genrebyten_och_hoppar_over_andra_rader(tmp_path: Path) -> None:
    """De äldsta raderna saknar fältets namn och är genrebyten."""
    logg = tmp_path / "byten.jsonl"
    rader = [
        '{"fore":["Dance"],"efter":["2 RADIO ROCK"]}',
        '{"falt":"genre","fore":["Dance"],"efter":["2 RADIO ROCK"]}',
        '{"falt":"titel","fore":["Dance"],"efter":["X"]}',
        "trasig",
        "[]",
    ]
    logg.write_text("\n".join(rader), encoding="utf-8")
    assert tidigare_byten(logg) == {"Dance": {ROCK: 2}}


@pytest.mark.parametrize(
    ("byten", "genren"),
    [
        pytest.param({}, HOUSE, id="utan byten"),
        pytest.param({"Dance": Counter({ROCK: 9})}, ROCK, id="nio byten fran Dance"),
    ],
)
def test_tidigare_byten_gor_genren_troligare(byten: dict[str, Counter[str]], genren: str) -> None:
    assert Gissare([*SORTERADE, EN_HOUSE_TILL], byten).forslag([OKAND])[0] == genren
