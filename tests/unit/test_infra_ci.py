"""Kontot för driftsättningen har bara rollerna i R15 punkt 4 och 7 (T146).

`tests/infra/ci/ci.tftest.hcl` prövar att varje roll ges där den ska, men ett prov i `tofu test`
ser bara de resurser det nämner. Det här provet läser `infra/ci/*.tf` som text och
kontrollerar att inga andra roller än de fyra står i modulen: `roles/iam.workloadIdentityUser`
för den federerade identiteten på kontot, `roles/storage.objectAdmin` på state-bucketen och
`roles/iam.serviceAccountViewer` och `roles/serviceusage.serviceUsageConsumer` på projektet.
Det visar också att sökningen hittar en roll i en påhittad modul.
"""

import re
from pathlib import Path

import pytest
from grindprojekt import skriv

REPOT = Path(__file__).resolve().parents[2]
MODULEN = "infra/ci"
ROLL = re.compile(r"roles/[A-Za-z0-9_.]+")
ROLLERNA = {
    "roles/iam.workloadIdentityUser",
    "roles/storage.objectAdmin",
    "roles/iam.serviceAccountViewer",
    "roles/serviceusage.serviceUsageConsumer",
}


def _modulens_filer(rot: Path) -> list[Path]:
    return sorted((rot / MODULEN).glob("*.tf"))


def _rollerna_i_modulen(rot: Path) -> set[str]:
    return {roll for fil in _modulens_filer(rot) for roll in ROLL.findall(fil.read_text("utf-8"))}


def test_modulen_infra_ci_finns() -> None:
    assert _modulens_filer(REPOT), f"{MODULEN} har inga .tf-filer (R15 punkt 2)"


def test_kontot_far_bara_rollerna_i_r15() -> None:
    rollerna = _rollerna_i_modulen(REPOT)
    assert rollerna == ROLLERNA, (
        f"{MODULEN} har rollerna {sorted(rollerna)}, men bara {sorted(ROLLERNA)} är beslutade "
        "(R15 punkt 4 och 7)"
    )


@pytest.mark.parametrize(
    ("text", "forvantat"),
    [
        ('  role = "roles/owner"\n', {"roles/owner"}),
        ('  for_each = toset(["roles/a.b", "roles/c.dE"])\n', {"roles/a.b", "roles/c.dE"}),
        ('  account_id = "sortering-ci"\n', set()),
    ],
)
def test_sokningen_hittar_rollerna_i_en_pahittad_modul(
    tmp_path: Path, text: str, forvantat: set[str]
) -> None:
    skriv(tmp_path, f"{MODULEN}/main.tf", text)
    assert _rollerna_i_modulen(tmp_path) == forvantat
