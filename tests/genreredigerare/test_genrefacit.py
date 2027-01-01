# SPDX-License-Identifier: GPL-2.0-or-later
"""Signaturen och genren ur taggen är desamma i verktyget som i tjänsten (T225, R26 punkt 1, 4 och
10 i specs/002-sortering)."""

import pytest
from genrefacit import GENRERNA, SIGNATURERNA
from nya_genrer import genren_ur_taggen, signaturen


@pytest.mark.parametrize(("genretagg", "signatur"), SIGNATURERNA.items())
def test_signaturen_ar_den_i_facit(genretagg: str, signatur: str) -> None:
    assert signaturen(genretagg) == signatur


@pytest.mark.parametrize(("genretagg", "genre"), GENRERNA.items())
def test_genren_ur_taggen_ar_den_i_facit(genretagg: str, genre: str | None) -> None:
    assert genren_ur_taggen(genretagg) == genre
