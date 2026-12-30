"""Containerns tagg och dess väg till registren (T065, R24 punkt 5 och 6 i spec 002).

`scripts/containertagg.py` skriver taggen på standard ut: en kontrollsumma av `Dockerfile` och
allt som `Dockerfile` kopierar. Proven kör skriptet i en kopia av de filerna, utan git. Vilka
filer det är läses ur repots `Dockerfile`, så att en ny `COPY` måste ingå i taggen.

Jobben `bygg`, `test` och `prod` i `driftsatt.yml` körs på riktigt med de påhittade verktygen i
`tests/hjalp/falskt_verktyg.py`, som säger vilka kommandon de kan. Containern byggs en gång, förs
mellan jobben som en artefakt och laddas bara upp när taggen inte finns i miljöns register.
OpenTofu får alltid containern med digesten från registret, och samma version får taggen `aktuell`
före `tofu plan` (R24 punkt 7).
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest
import yaml

REPOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOT / "tests/hjalp"))

from arbetsflode import Arbetsflodet, RottSteg

SKRIPTET = "scripts/containertagg.py"
# Reglerna för en tagg i Docker: högst 128 tecken, och inte en punkt eller ett streck först.
EN_TAGG = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}")
UTANFOR = ["README.md", "Makefile", "docs/drift.md", "tests/e2e/jobb.test.ts", "infra/ci/main.tf"]
SKRAPET = shutil.ignore_patterns("__pycache__", ".terraform")
SKRIPTETS_GRANS = 30  # sekunder
# Taggen på versionen som driftsätts, som gallringen aldrig raderar (R24 punkt 7).
AKTUELL = ":aktuell"
# Registrets svar när taggen inte finns, och andra fel. Alla har projektets id, som Googles egna.
SAKNAS = "{bild}: not found"
REGISTERFELEN = {
    "nekad åtkomst": "failed to authorize: 403 Forbidden: Permission "
    '"artifactregistry.repositories.downloadArtifacts" denied on resource '
    '"projects/{projekt}/locations/europe-north2/repositories/sortering"',
    "serverfel": "{bild}: unexpected status from HEAD request: 500 Internal Server Error",
    "registret saknas": '{bild}: name unknown: Repository "sortering" in {projekt} not found',
}


def _hemligheterna(miljon: str) -> dict[str, str]:
    return {
        "GCP_WIF_PROVIDER": "projects/123456789012/locations/global/pahittat",
        "GCP_CI_KONTO": f"pahittat-konto-{miljon}",
        "GCP_PROJEKT": f"pahittat-projekt-{miljon}",
        "GCP_STATE_BUCKET": f"pahittad-bucket-{miljon}",
        "DELAD_ENHET": f"pahittad-enhet-{miljon}",
        "LARMKANAL": f"pahittad-larmkanal-{miljon}",
    }


# --- Taggen ------------------------------------------------------------------------------


def _kopierade() -> list[str]:
    """Källorna i varje `COPY` ur repot i `Dockerfile`, till exempel `src` och `package.json`."""
    texten = (REPOT / "Dockerfile").read_text(encoding="utf-8")
    raderna = re.findall(r"^COPY\s+(?!--from)(.+)$", texten, re.MULTILINE)
    orden = [[ordet for ordet in rad.split() if not ordet.startswith("--")] for rad in raderna]
    return [kallan.removeprefix("./").rstrip("/") for rad in orden for kallan in rad[:-1]]


def _filerna_i(sokvag: str) -> list[str]:
    hela = REPOT / sokvag
    filerna = [hela] if hela.is_file() else [f for f in hela.rglob("*") if f.is_file()]
    return sorted(str(fil.relative_to(REPOT)) for fil in filerna)


INNEHALLET = ["Dockerfile", *(fil for kallan in _kopierade() for fil in _filerna_i(kallan))]


def _kopiera_repot(malet: Path) -> Path:
    """Det som jobben i driftsättningen och skriptet kan behöva ur repot."""
    for sokvag in ("scripts", "infra/sortering", *_kopierade()):
        if (REPOT / sokvag).is_dir():
            shutil.copytree(REPOT / sokvag, malet / sokvag, ignore=SKRAPET)
    for fil in ("Dockerfile", *(k for k in _kopierade() if (REPOT / k).is_file())):
        shutil.copy(REPOT / fil, malet / fil)
    return malet


def _lagg_till(fil: Path, text: str) -> None:
    fil.parent.mkdir(parents=True, exist_ok=True)
    with fil.open("a", encoding="utf-8") as oppen:
        oppen.write(text)


def _taggen(repot: Path) -> str:
    svar = subprocess.run(
        [sys.executable, str(repot / SKRIPTET)],
        cwd=repot,
        capture_output=True,
        text=True,
        timeout=SKRIPTETS_GRANS,
        check=False,
    )
    assert svar.returncode == 0, svar.stderr
    return svar.stdout.removesuffix("\n")


def _innehallet_i(repot: Path) -> dict[Path, bytes]:
    return {fil: fil.read_bytes() for fil in repot.rglob("*") if fil.is_file()}


@dataclass(frozen=True)
class DeladKopia:
    """En kopia av repot som proven för taggen delar, med taggen och innehållet från början."""

    repot: Path
    taggen: str
    ursprunget: dict[Path, bytes]

    def aterstall(self) -> None:
        """Samma filer med samma innehåll som från början. Tomma kataloger får stå kvar."""
        nu = _innehallet_i(self.repot)
        for ny in nu.keys() - self.ursprunget.keys():
            ny.unlink()
        for fil, innehallet in self.ursprunget.items():
            if nu.get(fil) != innehallet:
                fil.write_bytes(innehallet)


@pytest.fixture(scope="session")
def sessionens_kopia(tmp_path_factory: pytest.TempPathFactory) -> DeladKopia:
    """Används bara genom `kopian`, som återställer den. Varje arbetare i xdist har sin egen."""
    repot = _kopiera_repot(tmp_path_factory.mktemp("containertaggen") / "repot")
    return DeladKopia(repot, _taggen(repot), _innehallet_i(repot))


@pytest.fixture
def kopian(sessionens_kopia: DeladKopia) -> Iterator[DeladKopia]:
    """Den delade kopian, som återställs efter varje fall, också när fallet faller."""
    yield sessionens_kopia
    sessionens_kopia.aterstall()


def test_taggen_ar_en_rad_som_docker_godtar(kopian: DeladKopia) -> None:
    assert EN_TAGG.fullmatch(kopian.taggen), repr(kopian.taggen)


def test_samma_innehall_ger_samma_tagg_i_en_annan_katalog_med_andra_tider(
    kopian: DeladKopia, tmp_path: Path
) -> None:
    # Den andra kopian får nya ändringstider, som en ny utcheckning.
    assert _taggen(_kopiera_repot(tmp_path / "andra")) == kopian.taggen


@pytest.mark.parametrize("fil", INNEHALLET)
def test_en_andring_i_en_fil_som_containern_byggs_av_ger_en_ny_tagg(
    fil: str, kopian: DeladKopia
) -> None:
    _lagg_till(kopian.repot / fil, "\n")
    assert _taggen(kopian.repot) != kopian.taggen, f"{fil} ingår inte i taggen"


@pytest.mark.parametrize("fil", ["src/sortering/ny.ts", "config/sortering/ny.json"])
def test_en_ny_fil_i_containerns_kataloger_ger_en_ny_tagg(fil: str, kopian: DeladKopia) -> None:
    _lagg_till(kopian.repot / fil, "")
    assert _taggen(kopian.repot) != kopian.taggen


def test_en_fil_som_byter_namn_ger_en_ny_tagg(kopian: DeladKopia) -> None:
    jobbet = kopian.repot / "src/ingangar/jobb.ts"
    jobbet.rename(jobbet.with_name("jobbet.ts"))
    assert _taggen(kopian.repot) != kopian.taggen


@pytest.mark.parametrize("fil", UTANFOR)
def test_en_andring_utanfor_containern_ger_samma_tagg(fil: str, kopian: DeladKopia) -> None:
    _lagg_till(kopian.repot / fil, "en ändring\n")
    assert _taggen(kopian.repot) == kopian.taggen


# --- Containerns väg till registren --------------------------------------------------------


def _arbetsflodet(tmp_path: Path) -> Arbetsflodet:
    texten = (REPOT / ".github/workflows/driftsatt.yml").read_text(encoding="utf-8")
    korningen = tmp_path / "korningen"
    korningen.mkdir()
    return Arbetsflodet(korningen, _kopiera_repot(tmp_path / "repot"), yaml.safe_load(texten))


def _driftsatt(flodet: Arbetsflodet, *miljoerna: str) -> dict[str, Any]:
    """En merge: bygget och sedan driftsättningen i miljöerna. Ger verktygens tillstånd efteråt."""
    flodet.andra_tillstandet(uppladdade=[], tofu=[])
    flodet.kor_jobbet("bygg", {})
    for miljon in miljoerna:
        flodet.kor_jobbet(miljon, _hemligheterna(miljon))
    return flodet.tillstandet()


def _planens_variabler(tillstandet: dict[str, Any]) -> dict[str, str]:
    planerna = [k["variabler"] for k in tillstandet["tofu"] if k["kommando"] == "plan"]
    assert len(planerna) == 1, f"{len(planerna)} tofu plan"
    return planerna[0]


def _containrarna(tillstandet: dict[str, Any]) -> dict[str, dict[str, str]]:
    """Registrens innehåll med containrarnas egna taggar, alltså utan taggen `aktuell`."""
    registret = tillstandet["registret"]
    return {bild: v for bild, v in registret.items() if not bild.endswith(AKTUELL)}


def _aktuell(tillstandet: dict[str, Any], miljon: str) -> str:
    """Containern som taggen `aktuell` i miljöns register pekar på, med digest."""
    traffar = [
        f"{bild.removesuffix(AKTUELL)}@{version['digest']}"
        for bild, version in tillstandet["registret"].items()
        if bild.endswith(AKTUELL) and bild.split("/")[1] == f"pahittat-projekt-{miljon}"
    ]
    assert len(traffar) == 1, f"{len(traffar)} versioner i {miljon} har taggen aktuell"
    return traffar[0]


def test_containern_byggs_en_gang_och_samma_laggs_i_bada_miljoernas_register(
    tmp_path: Path,
) -> None:
    tillstandet = _driftsatt(_arbetsflodet(tmp_path), "test", "prod")
    projekten = [bild.split("/")[1] for bild in _containrarna(tillstandet)]
    byggena = {i_registret["bygget"] for i_registret in tillstandet["registret"].values()}
    assert tillstandet["byggen"] == 1
    assert projekten == ["pahittat-projekt-test", "pahittat-projekt-prod"]
    assert byggena == {"bygge-1"}


@pytest.mark.parametrize("miljon", ["test", "prod"])
def test_containern_laggs_i_miljons_register_med_taggen(miljon: str, tmp_path: Path) -> None:
    flodet = _arbetsflodet(tmp_path)
    uppladdade = _driftsatt(flodet, miljon)["uppladdade"]
    registret = f"europe-north2-docker.pkg.dev/pahittat-projekt-{miljon}/sortering"
    ratt = re.compile(rf"{re.escape(registret)}/[^/:@]+:{re.escape(_taggen(flodet.repot))}")
    assert len(uppladdade) == 1 and ratt.fullmatch(uppladdade[0]), uppladdade


@pytest.mark.parametrize("miljon", ["test", "prod"])
def test_opentofu_far_containern_med_digest_och_miljons_varden(miljon: str, tmp_path: Path) -> None:
    tillstandet = _driftsatt(_arbetsflodet(tmp_path), miljon)
    variablerna = _planens_variabler(tillstandet)
    ((bilden, i_registret),) = _containrarna(tillstandet).items()
    utan_tagg = bilden.rsplit(":", 1)[0]
    med_digest = {f"{namn}@{i_registret['digest']}" for namn in (bilden, utan_tagg)}
    assert variablerna.get("projekt") == f"pahittat-projekt-{miljon}"
    assert variablerna.get("delad_enhet") == f"pahittad-enhet-{miljon}"
    assert variablerna.get("container") in med_digest, variablerna


# Schemat finns bara i prod, och larmet går till miljöns mejlkanal (T080, T081, R24 punkt 13).
@pytest.mark.parametrize("miljon", ["test", "prod"])
def test_opentofu_far_miljon_och_larmkanalen(miljon: str, tmp_path: Path) -> None:
    variablerna = _planens_variabler(_driftsatt(_arbetsflodet(tmp_path), miljon))
    assert variablerna.get("miljo") == miljon
    assert variablerna.get("larmkanal") == f"pahittad-larmkanal-{miljon}"


@pytest.mark.parametrize("miljon", ["test", "prod"])
def test_en_befintlig_tagg_laddas_inte_upp_igen_och_opentofu_far_dess_digest(
    miljon: str, tmp_path: Path
) -> None:
    flodet = _arbetsflodet(tmp_path)
    forsta = _planens_variabler(_driftsatt(flodet, miljon))["container"]
    # Nästa merge bygger samma innehåll igen, och det nya bygget skulle få en annan digest.
    tillstandet = _driftsatt(flodet, miljon)
    assert tillstandet["byggen"] == 2
    assert tillstandet["uppladdade"] == []
    assert _planens_variabler(tillstandet)["container"] == forsta


def test_ett_andrat_innehall_laddas_upp_med_en_ny_tagg(tmp_path: Path) -> None:
    flodet = _arbetsflodet(tmp_path)
    forsta = _planens_variabler(_driftsatt(flodet, "test"))["container"]
    _lagg_till(flodet.repot / "src/ingangar/jobb.ts", "\n")
    tillstandet = _driftsatt(flodet, "test")
    assert len(tillstandet["uppladdade"]) == 1
    assert len(_containrarna(tillstandet)) == 2
    assert _planens_variabler(tillstandet)["container"] != forsta


@pytest.mark.parametrize("miljon", ["test", "prod"])
def test_versionen_som_driftsatts_har_taggen_aktuell(miljon: str, tmp_path: Path) -> None:
    tillstandet = _driftsatt(_arbetsflodet(tmp_path), miljon)
    assert _aktuell(tillstandet, miljon) == _planens_variabler(tillstandet)["container"]


@pytest.mark.parametrize("miljon", ["test", "prod"])
def test_aktuell_flyttas_till_det_nya_innehallet_och_tillbaka_vid_en_aterstallning(
    miljon: str, tmp_path: Path
) -> None:
    flodet = _arbetsflodet(tmp_path)
    jobbet = flodet.repot / "src/ingangar/jobb.ts"
    ursprunget = jobbet.read_bytes()
    forsta = _aktuell(_driftsatt(flodet, miljon), miljon)

    _lagg_till(jobbet, "\n")
    andrat = _driftsatt(flodet, miljon)
    jobbet.write_bytes(ursprunget)
    aterstallt = _driftsatt(flodet, miljon)

    assert _aktuell(andrat, miljon) == _planens_variabler(andrat)["container"] != forsta
    assert _aktuell(aterstallt, miljon) == _planens_variabler(aterstallt)["container"] == forsta
    assert aterstallt["uppladdade"] == []


def _driftsatt_med_registerfel(
    tmp_path: Path, miljon: str, registerfel: dict[str, str]
) -> tuple[dict[str, Any], str]:
    """Driftsättningen stoppas av ett rött steg. Ger verktygens tillstånd och allt som skrevs ut."""
    flodet = _arbetsflodet(tmp_path)
    flodet.andra_tillstandet(registerfel=registerfel)
    with pytest.raises(RottSteg):
        _driftsatt(flodet, miljon)
    return flodet.tillstandet(), "\n".join(flodet.utskrifterna)


def _planer_och_apply(tillstandet: dict[str, Any]) -> list[str]:
    return [k["kommando"] for k in tillstandet["tofu"] if k["kommando"] in ("plan", "apply")]


def _avslojade(utskriften: str, miljon: str) -> list[str]:
    """Namnen på det som inte får synas i den publika loggen (R15 punkt 6 i spec 001)."""
    hemligt = {"projektets id": f"pahittat-projekt-{miljon}", "token": "pahittad-token"}
    return [namn for namn, varde in hemligt.items() if varde in utskriften]


@pytest.mark.parametrize("miljon", ["test", "prod"])
@pytest.mark.parametrize("felet", REGISTERFELEN.values(), ids=REGISTERFELEN.keys())
def test_ett_annat_fel_an_att_taggen_saknas_stoppar_jobbet_utan_uppladdning(
    felet: str, miljon: str, tmp_path: Path
) -> None:
    tillstandet, utskriften = _driftsatt_med_registerfel(tmp_path, miljon, {"fore": felet})
    assert tillstandet["uppladdade"] == []
    assert _planer_och_apply(tillstandet) == []
    assert _avslojade(utskriften, miljon) == []


@pytest.mark.parametrize("miljon", ["test", "prod"])
@pytest.mark.parametrize("felet", [*REGISTERFELEN.values(), SAKNAS], ids=[*REGISTERFELEN, "saknas"])
def test_en_digest_som_inte_gar_att_lasa_efter_uppladdningen_stoppar_jobbet(
    felet: str, miljon: str, tmp_path: Path
) -> None:
    tillstandet, utskriften = _driftsatt_med_registerfel(tmp_path, miljon, {"efter": felet})
    assert len(tillstandet["uppladdade"]) == 1
    assert _planer_och_apply(tillstandet) == []
    assert _avslojade(utskriften, miljon) == []


@pytest.mark.parametrize("miljon", ["test", "prod"])
@pytest.mark.parametrize("felet", REGISTERFELEN.values(), ids=REGISTERFELEN.keys())
def test_taggen_aktuell_som_inte_gar_att_flytta_stoppar_jobbet(
    felet: str, miljon: str, tmp_path: Path
) -> None:
    tillstandet, utskriften = _driftsatt_med_registerfel(tmp_path, miljon, {"flytt": felet})
    assert _planer_och_apply(tillstandet) == []
    assert _avslojade(utskriften, miljon) == []


def test_prod_hittar_containern_efter_en_omkorning_av_roktestet(tmp_path: Path) -> None:
    # Bara de röda jobben körs om, så bygg har kvar försök 1 när prod kör i försök 2 (R23 punkt 3).
    flodet = _arbetsflodet(tmp_path)
    _driftsatt(flodet, "test")
    flodet.kor_jobbet("prod", _hemligheterna("prod"), forsok=2)
    assert len(_containrarna(flodet.tillstandet())) == 2
