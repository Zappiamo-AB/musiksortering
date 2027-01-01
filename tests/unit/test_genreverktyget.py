"""`make genrer`, `make genreprov` och dess plats i `make check` och CI, de låsta beroendena,
licenstexten och Dependabot för genreredigeraren (T212, R25 punkt 2, 3, 5 och 6).

Provet av `make genrer` kör verktyget i en tillfällig kopia av projektet, så att den låsta miljön
inte skapas i repot. Det ger verktyget en mapp som inte finns: då svarar det med den fullständiga
sökvägen och avslutas innan gränssnittet startar. De andra proven av målen har ett påhittat `uv`
först i PATH och kör inga prov.
"""

import sys
import tomllib
from itertools import pairwise
from pathlib import Path
from typing import Any

import pytest
import yaml

REPOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOT / "tests/hjalp"))

from genreverktyget import KATALOGEN, VERKTYGET, kor, med_falskt_uv, ren_miljo, uvs_argument
from projektkopia import kopiera_projektet

# Sekunder. Marginal för att uv första gången hämtar verktygets paket.
MALETS_GRANS = 180
BEROENDENA = {"mutagen": "1.48.1", "textual": "8.2.8"}


# --- make genrer ---------------------------------------------------------------------------------


@pytest.mark.parametrize("argument", [[], ["MAPP="]], ids=["utan MAPP", "tom MAPP"])
def test_make_genrer_utan_mapp_sager_hur_det_anvands(tmp_path: Path, argument: list[str]) -> None:
    miljon = med_falskt_uv(ren_miljo(), tmp_path)
    svar = kor(["make", "genrer", *argument], REPOT, miljon, MALETS_GRANS)
    assert svar.returncode != 0, svar.stdout
    assert "make genrer MAPP=" in svar.stderr, svar.stderr
    assert uvs_argument(tmp_path) == []


def test_make_genrer_kor_klonens_version_med_mappen(tmp_path: Path) -> None:
    """Mappen är relativ och har ett mellanslag, som Manuell hantering."""
    klonen = (tmp_path / "klonen").resolve()
    kopiera_projektet(klonen, utom=("tests/", "node_modules/"))
    svar = kor(["make", "genrer", "MAPP=finns inte"], klonen, ren_miljo(), MALETS_GRANS)
    assert svar.returncode != 0, svar.stdout
    assert f"{klonen}/finns inte är ingen mapp." in svar.stderr, svar.stderr


# --- make genreprov ------------------------------------------------------------------------------


def _argumenten_i(mal: str, katalog: Path) -> list[str]:
    """Argumenten som målet ger `uv`."""
    katalog.mkdir()
    svar = kor(["make", mal], REPOT, med_falskt_uv(ren_miljo(), katalog), MALETS_GRANS)
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return uvs_argument(katalog)


def _pytestversionen(argument: list[str]) -> list[str]:
    return [
        varde
        for flaggan, varde in pairwise(argument)
        if flaggan == "--with" and varde.startswith("pytest==")
    ]


def test_make_genreprov_kor_proven_i_den_lasta_miljon(tmp_path: Path) -> None:
    argument = _argumenten_i("genreprov", tmp_path / "genreprov")
    assert any(KATALOGEN in varde for varde in argument), argument
    assert {"--frozen", "--locked"} & set(argument), argument
    assert any(varde.rstrip("/").endswith("tests/genreredigerare") for varde in argument), argument


def test_make_genreprov_har_samma_version_av_pytest_som_pythonprov(tmp_path: Path) -> None:
    genreprov = _pytestversionen(_argumenten_i("genreprov", tmp_path / "genreprov"))
    assert genreprov == _pytestversionen(_argumenten_i("pythonprov", tmp_path / "pythonprov"))
    assert len(genreprov) == 1


def _kommandona(*argument: str) -> list[str]:
    """Raderna som `make -n` skulle köra, utan att köra dem."""
    svar = kor(["make", "-n", *argument], REPOT, ren_miljo(), MALETS_GRANS)
    assert svar.returncode == 0, svar.stdout + svar.stderr
    return [rad for rad in svar.stdout.splitlines() if rad.strip()]


def test_make_genreprov_har_en_total_grans_pa_120_sekunder() -> None:
    assert "scripts/tidsgrans.py 120 -- " in "\n".join(_kommandona("genreprov"))


@pytest.mark.parametrize("pythonprov", ["ja", "nej"])
def test_make_check_kor_genreprov_pa_samma_villkor_som_pythonprov(pythonprov: str) -> None:
    i_check = _kommandona("check", f"PYTHONPROV={pythonprov}")
    kors = [kommando in i_check for kommando in _kommandona("genreprov")]
    assert kors == [pythonprov == "ja"] * len(kors)


def _las_yaml(fil: str) -> Any:
    return yaml.safe_load((REPOT / fil).read_text(encoding="utf-8"))


def test_ci_kor_genreprov_i_jobbet_verktyg() -> None:
    stegen = _las_yaml(".github/workflows/ci.yml")["jobs"]["verktyg"]["steps"]
    assert [steg for steg in stegen if "make genreprov" in steg.get("run", "")]


# --- Beroendena och licensen ---------------------------------------------------------------------


def _las_toml(namn: str) -> dict[str, Any]:
    return tomllib.loads((VERKTYGET / namn).read_text(encoding="utf-8"))


def _paketen() -> list[dict[str, Any]]:
    """De låsta paketen, utan verktyget självt."""
    return [paket for paket in _las_toml("uv.lock")["package"] if "registry" in paket["source"]]


def test_pyproject_har_de_exakta_versionerna() -> None:
    beroendena = _las_toml("pyproject.toml")["project"]["dependencies"]
    assert sorted(beroendena) == [f"{namn}=={version}" for namn, version in BEROENDENA.items()]


def test_uv_lock_har_samma_versioner_och_de_indirekta_beroendena() -> None:
    lasta = {paket["name"]: paket["version"] for paket in _paketen()}
    assert lasta.items() >= BEROENDENA.items()
    assert "rich" in lasta, "textual kräver rich"


def test_varje_fil_i_uv_lock_har_en_kontrollsumma() -> None:
    filerna = [
        fil for paket in _paketen() for fil in [*paket.get("wheels", []), paket.get("sdist")] if fil
    ]
    assert filerna
    assert [fil for fil in filerna if not fil.get("hash", "").startswith("sha256:")] == []


def test_uv_lock_stammer_med_pyproject() -> None:
    kommandot = ["uv", "lock", "--check", "--project", str(VERKTYGET)]
    svar = kor(kommandot, REPOT, ren_miljo(), MALETS_GRANS)
    assert svar.returncode == 0, svar.stderr


def test_licenstexten_ar_gpl_version_2() -> None:
    texten = (VERKTYGET / "COPYING").read_text(encoding="utf-8")
    assert "GNU GENERAL PUBLIC LICENSE" in texten
    assert "Version 2, June 1991" in texten


# --- Dependabot ----------------------------------------------------------------------------------


def _ekosystemet(namn: str) -> dict[str, Any]:
    traffar = [
        post
        for post in _las_yaml(".github/dependabot.yml")["updates"]
        if post["package-ecosystem"] == namn
    ]
    assert len(traffar) == 1, f"ekosystemet {namn} finns {len(traffar)} gånger"
    return traffar[0]


def _undantaget_for_alla(post: dict[str, Any]) -> list[dict[str, Any]]:
    """Undantaget för huvudversioner. npm har också ett eget för typescript."""
    return [undantag for undantag in post["ignore"] if undantag["dependency-name"] == "*"]


def test_dependabot_foljer_verktygets_katalog() -> None:
    assert _ekosystemet("uv")["directory"].strip("/") == KATALOGEN


def test_dependabot_har_samma_installningar_for_uv_som_for_npm() -> None:
    uv, npm = _ekosystemet("uv"), _ekosystemet("npm")
    assert uv["schedule"] == npm["schedule"]
    assert uv["cooldown"] == npm["cooldown"]
    assert _undantaget_for_alla(uv) == _undantaget_for_alla(npm)
