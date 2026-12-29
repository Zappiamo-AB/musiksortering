"""Jobbet i `infra/sortering/` har inget schema (T061, R15 punkt 1 i 002-sortering).

Röktestet och provkörningarna startar jobbet i testmiljön. Modulen är densamma i båda miljöerna,
och prod har inte heller något schema i fas 1 (R24 punkt 9). `tofu test` ser bara de resurser det
nämner, så provet läser `infra/sortering/*.tf` som text. Det visar också att sökningen hittar ett
schema i en påhittad modul. Provet ändras när prod får sitt schema (T080).
"""

import re
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
MODULEN = "infra/sortering"
SCHEMARESURS = re.compile(r'resource\s+"google_cloud_scheduler_job"')
JOBBRESURS = re.compile(r'resource\s+"google_cloud_run_v2_job"\s+"sortering"')


def _filer_med(monster: re.Pattern[str], rot: Path) -> list[str]:
    filer = sorted((rot / MODULEN).glob("*.tf"))
    return [fil.name for fil in filer if monster.search(fil.read_text("utf-8"))]


def test_jobbet_finns_i_modulen_utan_schema() -> None:
    assert _filer_med(JOBBRESURS, REPOT), f"{MODULEN} har inte jobbet sortering (R24 punkt 3)"
    med_schema = _filer_med(SCHEMARESURS, REPOT)
    assert not med_schema, f"{med_schema} har ett schema, men testmiljön har inget (R15 punkt 1)"


@pytest.mark.parametrize(
    ("text", "forvantat"),
    [
        ('resource "google_cloud_scheduler_job" "schema" {}\n', ["main.tf"]),
        ('resource "google_cloud_run_v2_job" "sortering" {}\n', []),
    ],
)
def test_sokningen_hittar_ett_schema_i_en_pahittad_modul(
    tmp_path: Path, text: str, forvantat: list[str]
) -> None:
    skriv(tmp_path, f"{MODULEN}/main.tf", text)
    assert _filer_med(SCHEMARESURS, tmp_path) == forvantat
