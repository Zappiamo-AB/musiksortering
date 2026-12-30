"""Modulen `infra/ci/` ger bara de beslutade rollerna (T146, T061, T080, T081).

Rollerna står i R15 punkt 4 och 7 i 001-arbetssatt och i R24 punkt 2 och 11 i 002-sortering.
`tests/infra/ci/ci.tftest.hcl` prövar att varje roll ges där den ska, och i rätt miljö, men ett prov
i `tofu test` ser bara de resurser det nämner. Det här provet läser `infra/ci/*.tf` som text och
kontrollerar att inga andra roller än de beslutade i `ROLLERNA` står i modulen. CI får alltså
varken `roles/logging.configWriter`, som också får radera bucketen med revisionsloggen, eller en
roll som får läsa mejlkanalen och därmed gruppadressen (R24 punkt 11 och 13). Provet visar också
att sökningen hittar en roll i en påhittad modul.

Larmadressen och mejlkanalens namn ska vara känsliga (R24 punkt 13). Det syns inte i `tofu test`,
så de blocken läses också som text.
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
    "roles/run.developer",
    "roles/artifactregistry.writer",
    "roles/iam.serviceAccountUser",
    "roles/logging.viewer",
    "roles/run.viewer",
    "roles/run.invoker",
    "roles/monitoring.alertPolicyEditor",
    "roles/cloudscheduler.admin",
}
KANSLIG = re.compile(r"^\s*sensitive\s*=\s*true\b", re.MULTILINE)


def _modulens_filer(rot: Path) -> list[Path]:
    return sorted((rot / MODULEN).glob("*.tf"))


def _rollerna_i_modulen(rot: Path) -> set[str]:
    return {roll for fil in _modulens_filer(rot) for roll in ROLL.findall(fil.read_text("utf-8"))}


def _blocket(modulen: str, rubriken: str) -> str:
    """Blocket med rubriken, till den klammer som står först på en rad."""
    texten = "\n".join(fil.read_text("utf-8") for fil in sorted((REPOT / modulen).glob("*.tf")))
    traff = re.search(rf"^{re.escape(rubriken)} \{{$.*?^\}}$", texten, re.MULTILINE | re.DOTALL)
    assert traff, f"{modulen} saknar {rubriken} (R24 punkt 13)"
    return traff.group()


def test_modulen_infra_ci_finns() -> None:
    assert _modulens_filer(REPOT), f"{MODULEN} har inga .tf-filer (R15 punkt 2)"


def test_kontot_far_bara_rollerna_i_r15_och_r24() -> None:
    rollerna = _rollerna_i_modulen(REPOT)
    assert rollerna == ROLLERNA, (
        f"{MODULEN} har rollerna {sorted(rollerna)}, men bara {sorted(ROLLERNA)} är beslutade "
        "(R15 punkt 4 och 7, R24 punkt 2 och 11)"
    )


@pytest.mark.parametrize(
    ("modulen", "rubriken"),
    [
        ("infra/ci", 'variable "larmadress"'),
        ("infra/ci", 'output "larmkanal"'),
        ("infra/sortering", 'variable "larmkanal"'),
    ],
)
def test_larmadressen_och_mejlkanalens_namn_ar_kansliga(modulen: str, rubriken: str) -> None:
    blocket = _blocket(modulen, rubriken)
    assert KANSLIG.search(blocket), f"{rubriken} i {modulen} är inte sensitive (R24 punkt 13)"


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
