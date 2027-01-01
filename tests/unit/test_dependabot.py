"""Huvudversionerna och OpenTofu i `.github/dependabot.yml` (T231, R27 punkt 3 och 4).

Proven av basbilden står i `test_containern.py` och proven av uv i `test_genreverktyget.py`.
"""

import sys
from pathlib import Path

import pytest

REPOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOT / "tests/hjalp"))

from dependabot import ekosystemet, undantaget_for_alla

HUVUDVERSIONER = "version-update:semver-major"
TOFUKATALOGERNA = {"infra/ci", "infra/fakturering", "infra/sortering"}


# --- Huvudversioner (punkt 3) -----------------------------------------------------------


def test_dependabot_foreslar_nya_huvudversioner_av_actions() -> None:
    undantagen = ekosystemet("github-actions").get("ignore", [])
    assert [u for u in undantagen if HUVUDVERSIONER in u.get("update-types", [])] == []


@pytest.mark.parametrize("namnet", ["npm", "uv", "docker", "opentofu"])
def test_dependabot_foreslar_inte_nya_huvudversioner_av(namnet: str) -> None:
    assert undantaget_for_alla(ekosystemet(namnet)) == [
        {"dependency-name": "*", "update-types": [HUVUDVERSIONER]}
    ]


# --- OpenTofu (punkt 4) -----------------------------------------------------------------


def _bevakade_tofukataloger() -> set[str]:
    """Katalogerna i bevakningen. Ett mönster som `/infra/*` ger katalogerna det träffar."""
    return {
        katalogen.relative_to(REPOT).as_posix()
        for monstret in ekosystemet("opentofu")["directories"]
        for katalogen in REPOT.glob(monstret.strip("/"))
    }


def _kataloger_med_lasfil() -> set[str]:
    """Katalogerna under `infra/` med en låsfil, utan det som `tofu init` hämtar."""
    lasfilerna = (REPOT / "infra").glob("**/.terraform.lock.hcl")
    sokvagarna = [lasfilen.parent.relative_to(REPOT) for lasfilen in lasfilerna]
    return {sokvag.as_posix() for sokvag in sokvagarna if ".terraform" not in sokvag.parts}


def test_dependabot_bevakar_opentofu_i_de_tre_katalogerna() -> None:
    assert _bevakade_tofukataloger() >= TOFUKATALOGERNA


def test_dependabot_bevakar_varje_katalog_med_en_lasfil_for_opentofu() -> None:
    assert _kataloger_med_lasfil() - _bevakade_tofukataloger() == set()


def test_dependabot_har_samma_schema_och_vantetid_for_opentofu_som_for_npm() -> None:
    tofu, npm = ekosystemet("opentofu"), ekosystemet("npm")
    assert tofu["schedule"] == npm["schedule"]
    assert tofu["cooldown"] == npm["cooldown"]


def test_dependabot_samlar_opentofu_i_en_grupp() -> None:
    """Utan `group-by` blir det en PR per katalog."""
    grupperna = list(ekosystemet("opentofu")["groups"].values())
    assert grupperna == [{"group-by": "dependency-name", "patterns": ["*"]}]
