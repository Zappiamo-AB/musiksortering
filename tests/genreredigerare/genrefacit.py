# SPDX-License-Identifier: GPL-2.0-or-later
"""Facit för nya genrer, som också tjänsten provas mot (R26 punkt 10 i specs/002-sortering)."""

import json
from pathlib import Path

_FACIT = json.loads(
    (Path(__file__).resolve().parents[1] / "facit/nya-genrer.json").read_text(encoding="utf-8")
)
# Signaturen och genren för varje genretagg. Genren är None när taggen inte ger någon.
SIGNATURERNA: dict[str, str] = {rad["genretagg"]: rad["signatur"] for rad in _FACIT["signaturer"]}
GENRERNA: dict[str, str | None] = {rad["genretagg"]: rad["genre"] for rad in _FACIT["genrer"]}
