"""Miljöns id ligger aldrig i repot (T055 och T061, R13 punkt 6).

Variablerna och backendens inställningar läses från `*.tfvars` och `*.backend.hcl` under
`infra/`, som git ignorerar. En sparad plan från `tofu plan -out=<fil>.tfplan` har
variablernas värden i klartext, så git ignorerar också `*.tfplan` under `infra/`.
Exempelfilerna utan riktiga värden, `*.tfvars.example` och `*.backend.hcl.example`,
ignoreras inte, så att de kan committas. Provet frågar git med `git check-ignore --no-index`,
så att det bara är reglerna som prövas och filerna inte behöver finnas.
"""

import subprocess
from pathlib import Path

import pytest

REPOT = Path(__file__).resolve().parents[2]


def _ignoreras(sokvag: str) -> bool:
    svar = subprocess.run(
        ["git", "check-ignore", "-q", "--no-index", sokvag],
        cwd=REPOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert svar.returncode in (0, 1), svar.stderr
    return svar.returncode == 0


@pytest.mark.parametrize(
    "sokvag",
    [
        "infra/fakturering/terraform.tfvars",
        "infra/fakturering/prod.tfvars",
        "infra/fakturering/prod.backend.hcl",
        "infra/annan/test.tfvars",
        "infra/annan/test.backend.hcl",
        "infra/fakturering/fakturering.tfplan",
        "infra/annan/test.tfplan",
        "infra/sortering/test.tfvars",
        "infra/sortering/prod.tfvars",
        "infra/sortering/test.backend.hcl",
        "infra/sortering/prod.backend.hcl",
        "infra/sortering/test.tfplan",
        "infra/sortering/prod.tfplan",
    ],
)
def test_git_ignorerar_miljons_filer_under_infra(sokvag: str) -> None:
    assert _ignoreras(sokvag), f"git ignorerar inte {sokvag} (R13 punkt 6)"


@pytest.mark.parametrize(
    "sokvag",
    [
        "infra/fakturering/exempel.tfvars.example",
        "infra/fakturering/exempel.backend.hcl.example",
        "infra/sortering/exempel.tfvars.example",
        "infra/sortering/exempel.backend.hcl.example",
    ],
)
def test_git_ignorerar_inte_exempelfilerna(sokvag: str) -> None:
    assert not _ignoreras(sokvag), f"git ignorerar {sokvag}, som ska kunna committas"
