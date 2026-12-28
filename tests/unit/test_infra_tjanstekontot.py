"""Jobbets tjänstekonto har inga nycklar och skapas efter API:erna (T139, R14 punkt 1 och 2).

Jobbet får sina uppgifter från tjänstekontot som knyts till jobbet i Cloud Run, så ingen fil
under `infra/` har resursen `google_service_account_key`. Provet läser filerna som text och
hoppar över `.terraform/`, där `tofu init` lägger providern. Det visar också att sökningen
hittar resursen i en påhittad modul och att den läser modulen `infra/sortering/`, där kontot
skapas.

Kontot kräver att `iam.googleapis.com` är påslaget, så blocket för `google_service_account` i
`infra/sortering/` ska hänvisa till `google_project_service`, med `depends_on` eller med en
referens. Beroendet syns inte i `tofu test` med mockad provider och prövas därför här.
"""

import re
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
MODULEN = "infra/sortering"
NYCKELRESURS = re.compile(r'resource\s+"google_service_account_key"')
KONTORESURS = re.compile(r'resource\s+"google_service_account"\s+"[^"]+"\s*\{')


def _filer_under_infra(rot: Path) -> list[Path]:
    """Filerna under `infra/`, utom det som `tofu init` har hämtat till `.terraform/`."""
    filer = (rot / "infra").rglob("*")
    return [fil for fil in filer if fil.is_file() and ".terraform" not in fil.parts]


def _text(fil: Path) -> str:
    return fil.read_text(encoding="utf-8", errors="ignore")


def _filer_med_nyckelresurs(rot: Path) -> list[str]:
    return [
        str(fil.relative_to(rot))
        for fil in _filer_under_infra(rot)
        if NYCKELRESURS.search(_text(fil))
    ]


def _modulens_text() -> str:
    return "\n".join(_text(fil) for fil in sorted((REPOT / MODULEN).glob("*.tf")))


def _blocket_fran(text: str, start: int) -> str:
    """Blocket från klammern vid `start` till den klammer som stänger det."""
    djup = 0
    for plats in range(start, len(text)):
        djup += {"{": 1, "}": -1}.get(text[plats], 0)
        if djup == 0:
            return text[start : plats + 1]
    return text[start:]


def _kontoblocket() -> str:
    text = _modulens_text()
    traff = KONTORESURS.search(text)
    assert traff, f'{MODULEN} har ingen resurs "google_service_account" (R14 punkt 1)'
    return _blocket_fran(text, traff.end() - 1)


def test_ingen_fil_under_infra_har_resursen_google_service_account_key() -> None:
    hittade = _filer_med_nyckelresurs(REPOT)
    assert not hittade, f"google_service_account_key i {hittade}, jobbet ska inte ha nycklar (R14)"


def test_sokningen_efter_nycklar_laser_modulen_med_tjanstekontot() -> None:
    lasta = [fil for fil in _filer_under_infra(REPOT) if KONTORESURS.search(_text(fil))]
    i_modulen = [fil for fil in lasta if fil.parent == REPOT / MODULEN]
    assert i_modulen, f"sökningen läser ingen fil i {MODULEN} med tjänstekontot (R14 punkt 1)"


@pytest.mark.parametrize(
    ("text", "hittas"),
    [
        ('resource "google_service_account_key" "nyckel" {\n  service_account_id = "x"\n}\n', True),
        ('resource  "google_service_account_key"  "nyckel" {}\n', True),
        ('resource "google_service_account" "jobb" {\n  account_id = "sortering-jobb"\n}\n', False),
    ],
)
def test_sokningen_hittar_nyckelresursen_i_en_pahittad_modul(
    tmp_path: Path, text: str, hittas: bool
) -> None:
    skriv(tmp_path, "infra/pahittad/main.tf", text)
    skriv(tmp_path, "infra/pahittad/.terraform/kopia.tf", text)
    forvantat = ["infra/pahittad/main.tf"] if hittas else []
    assert _filer_med_nyckelresurs(tmp_path) == forvantat


def test_tjanstekontot_skapas_efter_att_api_erna_ar_paslagna() -> None:
    blocket = _kontoblocket()
    assert "google_project_service." in blocket, (
        f"tjänstekontot i {MODULEN} beror inte på google_project_service, "
        "men iam.googleapis.com krävs för att skapa det (R14 punkt 1)"
    )
