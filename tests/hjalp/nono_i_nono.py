"""Avgör om processen redan körs i en nono-sandlåda (R9 punkt 11).

Nono går inte att starta i nono, så proven som startar en egen sandlåda hoppas över där. De
hoppas över bara när både `NONO_CAP_FILE` är satt och kärnan säger att processen är i en
sandlåda. En satt variabel räcker alltså inte.

Modulen använder bara standardbiblioteket, så att den går att köra inne i en sandlåda som inte
når repot.
"""

from __future__ import annotations

import ctypes
import os
from collections.abc import Callable, Mapping

LIBSYSTEM = "/usr/lib/libSystem.B.dylib"


def karnan_sager_sandlada() -> bool:
    """`sandbox_check` utan åtgärd svarar 1 i en sandlåda och 0 utanför. Finns bara på macOS."""
    try:
        svar = ctypes.CDLL(LIBSYSTEM).sandbox_check(os.getpid(), None, 0)
    except (OSError, AttributeError):
        return False
    return svar == 1


def kors_i_nono(
    miljo: Mapping[str, str] = os.environ, karnan: Callable[[], bool] = karnan_sager_sandlada
) -> bool:
    return bool(miljo.get("NONO_CAP_FILE")) and karnan()
