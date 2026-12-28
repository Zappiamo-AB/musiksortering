"""Arbetsflödet för driftsättningen, `.github/workflows/driftsatt.yml` (T146).

Arbetsflödet körs bara vid push till `main`, aldrig för en PR (R15 punkt 8, R7 punkt 5). Bara
jobben `test` och `prod` får begära en token från GitHub (`id-token: write`), var och en i sin
miljö, och `prod` kör efter `test` (R15 punkt 6 och 8). Körningarna ligger i en
`concurrency`-grupp utan `cancel-in-progress`, varje jobb har `timeout-minutes`, alla actions
är låsta till en commit, OpenTofu har samma version som i `ci.yml` och utcheckningen sparar inte
jobbets token (R15 punkt 8).

Provet läser filen med PyYAML, som läser nyckeln `on` som `True`.
"""

import re
from pathlib import Path
from typing import Any

import pytest
import yaml

REPOT = Path(__file__).resolve().parents[2]
DRIFTSATT = REPOT / ".github/workflows/driftsatt.yml"
CI = REPOT / ".github/workflows/ci.yml"
MILJOJOBBEN = {"test": "test", "prod": "prod"}
SHA_LAST = re.compile(r"^[^@\s]+@[0-9a-f]{40}$")
AUTH = "google-github-actions/auth@9f7340860df7cdfaba9f643d21e26ff0024a5e77"
TOFU_VERSION = re.compile(r"^\s*tofu_version: (.+)$", re.MULTILINE)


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


def test_arbetsflodet_kors_bara_vid_push_till_main() -> None:
    assert _utlosarna() == {"push": {"branches": ["main"]}}, _utlosarna()


@pytest.mark.parametrize("utlosare", ["pull_request", "pull_request_target"])
def test_arbetsflodet_kors_inte_for_en_pr(utlosare: str) -> None:
    assert utlosare not in _utlosarna(), f"driftsatt.yml körs vid {utlosare} (R7 punkt 5)"


def test_arbetsflodet_ger_inte_id_token_till_alla_jobb() -> None:
    rattigheten = _rattigheten_id_token(_flodet().get("permissions", {}))
    assert rattigheten not in ("write", "write-all"), (
        "id-token: write ska bara stå i jobben test och prod (R15 punkt 8)"
    )


def test_bara_jobben_test_och_prod_har_id_token_write() -> None:
    med_token = {
        namn
        for namn, jobb in _jobben().items()
        if _rattigheten_id_token(jobb.get("permissions")) in ("write", "write-all")
    }
    assert med_token == set(MILJOJOBBEN), med_token


@pytest.mark.parametrize(("jobbet", "miljon"), MILJOJOBBEN.items())
def test_jobben_test_och_prod_kor_i_sin_miljo(jobbet: str, miljon: str) -> None:
    assert _miljon(_jobben().get(jobbet, {})) == miljon, f"jobbet {jobbet} (R15 punkt 6)"


def test_prod_kor_efter_test() -> None:
    assert "test" in _behoven(_jobben().get("prod", {})), "prod ska ha needs: test (R15 punkt 8)"


def test_korningarna_ligger_i_en_concurrency_grupp_som_inte_avbryts() -> None:
    concurrency = _flodet().get("concurrency")
    assert isinstance(concurrency, dict) and concurrency.get("group"), concurrency
    assert concurrency.get("cancel-in-progress", False) is False, concurrency


def test_varje_jobb_har_timeout_minutes() -> None:
    utan = [namn for namn, jobb in _jobben().items() if "timeout-minutes" not in jobb]
    assert _jobben(), "driftsatt.yml har inga jobb"
    assert not utan, f"jobben {utan} saknar timeout-minutes (constitution II, R15 punkt 8)"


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
def test_jobben_test_och_prod_checkar_ut_koden(jobbet: str) -> None:
    assert _utcheckningarna(_jobben().get(jobbet, {})), f"jobbet {jobbet} checkar inte ut koden"


def test_ingen_utcheckning_sparar_jobbets_token() -> None:
    utcheckningarna = [steg for jobb in _jobben().values() for steg in _utcheckningarna(jobb)]
    sparar = [
        steg
        for steg in utcheckningarna
        if steg.get("with", {}).get("persist-credentials") is not False
    ]
    assert not sparar, f"utcheckningar som sparar jobbets token: {sparar}"
