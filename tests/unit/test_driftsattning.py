"""Arbetsflödet för driftsättningen, `.github/workflows/driftsatt.yml` (T146, T154, T159, T065).

Arbetsflödet körs bara vid push till `main`, aldrig för en PR (R15 punkt 8, R7 punkt 5). Bara
jobben `test`, `roktest` och `prod` får begära en token från GitHub (`id-token: write`), i sin
miljö, och de kör i den ordningen (R15 punkt 6 och 8, R23 punkt 3). Före dem bygger jobbet `bygg`
containern, utan miljö, utan hemligheter och utan `id-token: write` (R24 punkt 5 i spec 002). Det
som bara gäller `roktest` prövas i `test_roktestet.py`, och containerns väg till registren i
`test_containertaggen.py`. Körningarna ligger i en
`concurrency`-grupp utan `cancel-in-progress`, varje jobb har `timeout-minutes`, alla actions
är låsta till en commit, OpenTofu har samma version som i `ci.yml` och utcheckningen sparar inte
jobbets token (R15 punkt 8).

Miljöns identifierare läses ur miljöhemligheter, aldrig ur variabler, så att GitHub maskerar dem
i den publika loggen. Projektets nummer finns bara inne i providerns namn, och därför maskerar
första steget i varje jobb det (R15 punkt 6, R7 punkt 3). Proven kör stegets skript med påhittade
providernamn, i en tom arbetskatalog som före utcheckningen.

Provet läser filen med PyYAML, som läser nyckeln `on` som `True`.
"""

import json
import os
import re
import subprocess
from pathlib import Path
from typing import Any

import pytest
import yaml

REPOT = Path(__file__).resolve().parents[2]
DRIFTSATT = REPOT / ".github/workflows/driftsatt.yml"
CI = REPOT / ".github/workflows/ci.yml"
MILJOJOBBEN = {"test": "test", "roktest": "test", "prod": "prod"}
SHA_LAST = re.compile(r"^[^@\s]+@[0-9a-f]{40}$")
AUTH = "google-github-actions/auth@9f7340860df7cdfaba9f643d21e26ff0024a5e77"
TOFU_VERSION = re.compile(r"^\s*tofu_version: (.+)$", re.MULTILINE)
# Var jobbet använder varje identifierare, och uttrycket som ska stå där (R15 punkt 6).
INLOGGNINGENS = {
    "workload_identity_provider": "${{ secrets.GCP_WIF_PROVIDER }}",
    "service_account": "${{ secrets.GCP_CI_KONTO }}",
}
DRIFTSATTNINGENS = {
    **INLOGGNINGENS,
    "PROJEKT": "${{ secrets.GCP_PROJEKT }}",
    "STATE_BUCKET": "${{ secrets.GCP_STATE_BUCKET }}",
}
# Röktestet kör inte OpenTofu. Projektets id läser bara dess eget steg (test_roktestet.py).
IDENTIFIERARNA = {
    "test": DRIFTSATTNINGENS,
    "roktest": INLOGGNINGENS,
    "prod": DRIFTSATTNINGENS,
}
VARIABEL = re.compile(r"\bvars\s*[.\[)]")
PROVIDERN = re.compile(r"^\$\{\{\s*secrets\.GCP_WIF_PROVIDER\s*\}\}$")
MASKERING = "::add-mask::"
# GitHubs kommandon för run-steg på Linux, utan shell och med shell: bash.
SKALEN = {
    None: ["bash", "-e", "-c"],
    "bash": ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c"],
}
PROJEKTNUMRET = "123456789012"
RESTEN = "locations/global/workloadIdentityPools/pahittad-pool/providers/pahittad-provider"
FELFORMADE = {
    "tomt": "",
    "utan nummer": f"projects//{RESTEN}",
    "id i stället för nummer": f"projects/pahittat-projekt/{RESTEN}",
    "bokstäver i numret": f"projects/{PROJEKTNUMRET}x/{RESTEN}",
    "annan text": "pahittad-text",
}
# Delar av de påhittade namnen, som inte får synas i utskriften.
AVSLOJANDE = re.compile(rf"pahitta[dt]|{PROJEKTNUMRET}")


def _flodet() -> dict[Any, Any]:
    return yaml.safe_load(DRIFTSATT.read_text(encoding="utf-8"))


def _utlosarna() -> dict[str, Any]:
    flodet = _flodet()
    return flodet.get("on", flodet.get(True)) or {}


def _jobben() -> dict[str, dict[str, Any]]:
    return _flodet().get("jobs") or {}


def _stegen(jobb: dict[str, Any]) -> list[dict[str, Any]]:
    return jobb.get("steps") or []


def _alla_steg() -> list[dict[str, Any]]:
    return [steg for jobb in _jobben().values() for steg in _stegen(jobb)]


def _actions() -> list[str]:
    return [str(steg["uses"]) for steg in _alla_steg() if "uses" in steg]


def _utcheckningarna(jobb: dict[str, Any]) -> list[dict[str, Any]]:
    return [
        steg for steg in _stegen(jobb) if str(steg.get("uses", "")).startswith("actions/checkout")
    ]


def _rattigheten_id_token(behorigheter: Any) -> Any:
    if isinstance(behorigheter, dict):
        return behorigheter.get("id-token")
    return behorigheter


def _miljon(jobb: dict[str, Any]) -> Any:
    miljo = jobb.get("environment")
    return miljo.get("name") if isinstance(miljo, dict) else miljo


def _behoven(jobb: dict[str, Any]) -> list[str]:
    behov = jobb.get("needs") or []
    return [behov] if isinstance(behov, str) else list(behov)


def _inloggningarna(jobbet: str) -> list[dict[str, Any]]:
    """Uppgifterna i jobbets inloggningar: en i test och prod och två i roktest (R24 punkt 8)."""
    stegen = _stegen(_jobben().get(jobbet, {}))
    inloggningarna = [steg.get("with", {}) for steg in stegen if steg.get("uses") == AUTH]
    antalet = 2 if jobbet == "roktest" else 1
    assert len(inloggningarna) == antalet, (
        f"jobbet {jobbet} har {len(inloggningarna)} inloggningar, det ska vara {antalet}"
    )
    return inloggningarna


def _maskeringssteget(jobbet: str) -> dict[str, Any]:
    forsta = next(iter(_stegen(_jobben().get(jobbet, {}))), {})
    assert MASKERING in forsta.get("run", ""), (
        f"första steget i jobbet {jobbet} maskerar inte projektets nummer (R15 punkt 6)"
    )
    return forsta


def _run_installningen(jobbet: str, namn: str) -> Any:
    """Stegets värde, annars jobbets och sist arbetsflödets förval, som GitHub väljer."""
    nivaerna = [_jobben().get(jobbet, {}), _flodet()]
    forvalen = [niva.get("defaults", {}).get("run", {}) for niva in nivaerna]
    kallorna = [_maskeringssteget(jobbet), *forvalen]
    return next((kalla[namn] for kalla in kallorna if namn in kalla), None)


def _arbetskatalogen(jobbet: str, arbetsytan: Path) -> Path:
    vald = str(_run_installningen(jobbet, "working-directory") or ".")
    return arbetsytan / re.sub(r"\$\{\{\s*github\.workspace\s*\}\}", str(arbetsytan), vald)


def _stegets_env(jobbet: str, providern: str) -> dict[str, str]:
    env = _maskeringssteget(jobbet).get("env", {})
    return {
        namn: providern if PROVIDERN.match(str(varde)) else str(varde)
        for namn, varde in env.items()
    }


def _kor_maskeringen(
    jobbet: str, providern: str, arbetsytan: Path
) -> subprocess.CompletedProcess[str]:
    """Kör stegets skript som GitHub gör, i en arbetsyta där koden inte är utcheckad än."""
    skalet = SKALEN[_run_installningen(jobbet, "shell")]
    return subprocess.run(
        [*skalet, _maskeringssteget(jobbet)["run"]],
        cwd=_arbetskatalogen(jobbet, arbetsytan),
        env={"PATH": os.environ["PATH"], **_stegets_env(jobbet, providern)},
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )


def test_arbetsflodet_kors_bara_vid_push_till_main() -> None:
    assert _utlosarna() == {"push": {"branches": ["main"]}}, _utlosarna()


@pytest.mark.parametrize("utlosare", ["pull_request", "pull_request_target"])
def test_arbetsflodet_kors_inte_for_en_pr(utlosare: str) -> None:
    assert utlosare not in _utlosarna(), f"driftsatt.yml körs vid {utlosare} (R7 punkt 5)"


def test_arbetsflodet_ger_inte_id_token_till_alla_jobb() -> None:
    rattigheten = _rattigheten_id_token(_flodet().get("permissions", {}))
    assert rattigheten not in ("write", "write-all"), (
        "id-token: write ska bara stå i jobben test, roktest och prod (R15 punkt 8)"
    )


def test_bara_jobben_test_roktest_och_prod_har_id_token_write() -> None:
    med_token = {
        namn
        for namn, jobb in _jobben().items()
        if _rattigheten_id_token(jobb.get("permissions")) in ("write", "write-all")
    }
    assert med_token == set(MILJOJOBBEN), med_token


@pytest.mark.parametrize(("jobbet", "miljon"), MILJOJOBBEN.items())
def test_jobben_test_roktest_och_prod_kor_i_sin_miljo(jobbet: str, miljon: str) -> None:
    assert _miljon(_jobben().get(jobbet, {})) == miljon, f"jobbet {jobbet} (R15 punkt 6)"


@pytest.mark.parametrize(("jobbet", "fore"), [("roktest", "test"), ("prod", "roktest")])
def test_roktestet_kor_efter_test_och_fore_prod(jobbet: str, fore: str) -> None:
    behoven = _behoven(_jobben().get(jobbet, {}))
    assert fore in behoven, f"{jobbet} ska ha needs: {fore} (R23 punkt 3)"


def test_containern_byggs_i_ett_jobb_utan_miljo_hemligheter_och_id_token() -> None:
    jobben = _jobben()
    assert "bygg" in jobben, "driftsatt.yml saknar jobbet bygg (R24 punkt 5)"
    behorigheterna = jobben["bygg"].get("permissions", _flodet().get("permissions"))
    assert behorigheterna == {"contents": "read"}, behorigheterna
    assert "environment" not in jobben["bygg"], "bygg kör i en miljö"
    assert not re.search(r"\bsecrets\b", json.dumps(jobben["bygg"])), "bygg läser en hemlighet"


@pytest.mark.parametrize("jobbet", ["test", "prod"])
def test_driftsattningen_vantar_pa_bygget(jobbet: str) -> None:
    assert "bygg" in _behoven(_jobben().get(jobbet, {})), f"{jobbet} ska ha needs: bygg"


def test_korningarna_ligger_i_en_concurrency_grupp_som_inte_avbryts() -> None:
    concurrency = _flodet().get("concurrency")
    assert isinstance(concurrency, dict) and concurrency.get("group"), concurrency
    assert concurrency.get("cancel-in-progress", False) is False, concurrency


def test_varje_jobb_har_timeout_minutes() -> None:
    utan = [namn for namn, jobb in _jobben().items() if "timeout-minutes" not in jobb]
    assert _jobben(), "driftsatt.yml har inga jobb"
    assert not utan, f"jobben {utan} saknar timeout-minutes (R15 punkt 8)"


def test_alla_actions_ar_lasta_till_en_commit() -> None:
    olasta = [action for action in _actions() if not SHA_LAST.match(action)]
    assert _actions(), "driftsatt.yml använder inga actions"
    assert not olasta, f"actions som inte är låsta till en commit: {olasta}"


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_jobben_loggar_in_med_auth_v3_1_0(jobbet: str) -> None:
    actions = [str(steg.get("uses", "")) for steg in _stegen(_jobben().get(jobbet, {}))]
    assert AUTH in actions, f"jobbet {jobbet} loggar inte in med {AUTH} (R15 punkt 8)"


def test_tofu_version_ar_samma_som_i_ci() -> None:
    i_ci = set(TOFU_VERSION.findall(CI.read_text(encoding="utf-8")))
    i_driftsatt = set(TOFU_VERSION.findall(DRIFTSATT.read_text(encoding="utf-8")))
    assert i_driftsatt, "driftsatt.yml saknar tofu_version (R15 punkt 8)"
    assert i_driftsatt == i_ci, f"driftsatt.yml {i_driftsatt}, ci.yml {i_ci}"


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_jobben_test_roktest_och_prod_checkar_ut_koden(jobbet: str) -> None:
    assert _utcheckningarna(_jobben().get(jobbet, {})), f"jobbet {jobbet} checkar inte ut koden"


def test_ingen_utcheckning_sparar_jobbets_token() -> None:
    utcheckningarna = [steg for jobb in _jobben().values() for steg in _utcheckningarna(jobb)]
    sparar = [
        steg
        for steg in utcheckningarna
        if steg.get("with", {}).get("persist-credentials") is not False
    ]
    assert not sparar, f"utcheckningar som sparar jobbets token: {sparar}"


def test_arbetsflodet_laser_inga_variabler() -> None:
    traffar = VARIABEL.findall(json.dumps(_flodet()))
    assert not traffar, f"driftsatt.yml läser vars på {len(traffar)} ställen (R15 punkt 6)"


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_inloggningen_och_jobbets_env_laser_ratt_miljohemlighet(jobbet: str) -> None:
    env = _jobben().get(jobbet, {}).get("env", {})
    # Bara namnen skrivs ut: ett värde i klartext ska inte hamna i den publika loggen från CI.
    fel = [
        namn
        for inloggningen in _inloggningarna(jobbet)
        for namn, uttrycket in IDENTIFIERARNA[jobbet].items()
        if {**env, **inloggningen}.get(namn) != uttrycket
    ]
    assert not fel, f"jobbet {jobbet} läser inte {fel} ur rätt hemlighet (R15 punkt 6)"


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_maskeringen_far_providern_via_stegets_env(jobbet: str) -> None:
    steget = _maskeringssteget(jobbet)
    ur_providern = [v for v in steget.get("env", {}).values() if PROVIDERN.match(str(v))]
    assert ur_providern, f"steget i {jobbet} får inte GCP_WIF_PROVIDER via env"
    assert "${{" not in steget["run"], f"skriptet i {jobbet} har ett uttryck i run"


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_maskeringen_hoppas_inte_over_och_stoppar_jobbet_vid_fel(jobbet: str) -> None:
    undantagen = {"if", "continue-on-error"} & set(_maskeringssteget(jobbet))
    assert not undantagen, f"steget i {jobbet} har {undantagen}"


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_maskeringen_gar_att_kora_fore_utcheckningen(jobbet: str, tmp_path: Path) -> None:
    katalogen = _arbetskatalogen(jobbet, tmp_path)
    assert katalogen.is_dir(), (
        f"stegets working-directory i {jobbet} finns inte före utcheckningen: "
        f"{_run_installningen(jobbet, 'working-directory')}"
    )


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
def test_maskeringen_maskerar_projektets_nummer(jobbet: str, tmp_path: Path) -> None:
    korningen = _kor_maskeringen(jobbet, f"projects/{PROJEKTNUMRET}/{RESTEN}", tmp_path)
    avslojande = [
        rad for rad in (korningen.stdout + korningen.stderr).splitlines() if AVSLOJANDE.search(rad)
    ]
    assert korningen.returncode == 0, korningen.stderr
    assert f"{MASKERING}{PROJEKTNUMRET}" in korningen.stdout.splitlines(), korningen.stdout
    assert avslojande == [f"{MASKERING}{PROJEKTNUMRET}"], avslojande


@pytest.mark.parametrize("jobbet", MILJOJOBBEN)
@pytest.mark.parametrize("providern", FELFORMADE.values(), ids=FELFORMADE.keys())
def test_ett_felformat_providernamn_stoppar_jobbet_utan_att_skrivas_ut(
    jobbet: str, providern: str, tmp_path: Path
) -> None:
    korningen = _kor_maskeringen(jobbet, providern, tmp_path)
    utskriften = korningen.stdout + korningen.stderr
    assert korningen.returncode != 0, "steget stoppade inte jobbet"
    assert MASKERING not in utskriften, utskriften
    assert not AVSLOJANDE.search(utskriften), utskriften
