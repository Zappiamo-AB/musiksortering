"""Skriptet som märker PR:er med konflikt mot main (beslut R5)."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "hjalp"))

import konflikter as skript
from falskt_gh import FalsktGh, lagg_gh_i_path

ETIKETT = skript.ETIKETT


def _pr(nummer: int, mergeable: str, etiketter: tuple[str, ...] = ()) -> skript.Pr:
    return skript.Pr(nummer=nummer, mergeable=mergeable, etiketter=frozenset(etiketter))


def test_konflikt_utan_etikett_far_etikett_och_kommentar() -> None:
    assert skript.atgard(_pr(1, "CONFLICTING")) == skript.Atgard.MARK


def test_konflikt_med_etikett_lamnas_ifred() -> None:
    assert skript.atgard(_pr(1, "CONFLICTING", (ETIKETT,))) == skript.Atgard.INGEN


def test_lost_konflikt_tar_bort_etiketten() -> None:
    assert skript.atgard(_pr(1, "MERGEABLE", (ETIKETT, "annan"))) == skript.Atgard.AVMARK


def test_utan_konflikt_och_etikett_gors_inget() -> None:
    assert skript.atgard(_pr(1, "MERGEABLE")) == skript.Atgard.INGEN


def test_okant_lage_vantar() -> None:
    assert skript.atgard(_pr(1, "UNKNOWN")) == skript.Atgard.INGEN
    assert skript.atgard(_pr(1, "UNKNOWN", (ETIKETT,))) == skript.Atgard.INGEN


def test_las_pr_tolkar_gh_json() -> None:
    data = '[{"number": 28, "mergeable": "CONFLICTING", "labels": [{"name": "konflikt"}]}]'
    assert skript.las_pr(data) == [_pr(28, "CONFLICTING", (ETIKETT,))]


def test_kommentaren_forklarar_varfor_ci_saknas() -> None:
    assert "kör inte" in skript.KOMMENTAR
    assert "git rebase origin/main" in skript.KOMMENTAR


def test_kommentaren_har_receptet_for_en_squash_mergad_bas() -> None:
    assert "git rebase --onto origin/main" in skript.KOMMENTAR


TASKS_FIL = "specs/001-webbplats/tasks.md"
ANNAN_TASKS_FIL = "specs/002-annat/tasks.md"

DIFF_MED_NYA_ID = f"""diff --git a/{TASKS_FIL} b/{TASKS_FIL}
--- a/{TASKS_FIL}
+++ b/{TASKS_FIL}
@@ -360,3 +360,5 @@
 - [X] T192 Oförändrad uppgift
+- [ ] T223 Ny uppgift
+- [ ] T224 Ny uppgift till
 - [ ] T010 Oförändrad uppgift
"""

DIFF_MED_ANDRAD_RAD = f"""diff --git a/{TASKS_FIL} b/{TASKS_FIL}
--- a/{TASKS_FIL}
+++ b/{TASKS_FIL}
@@ -360,3 +360,3 @@
 - [ ] T010 Oförändrad uppgift
-- [ ] T192 Gammal formulering
+- [ ] T192 Ny formulering
"""


def _pr_med_krock(mergeable: str, etiketter: tuple[str, ...] = ()) -> skript.Pr:
    return skript.Pr(
        nummer=1,
        mergeable=mergeable,
        etiketter=frozenset(etiketter),
        id_krockar=("T223", "T224"),
    )


def _tasks(*rader: str) -> str:
    """Texten i en `tasks.md` på `main` med raderna i den ordning de står."""
    return "".join(f"{rad}\n" for rad in rader)


ANNAN_SESSIONS_T223 = "- [ ] T223 En annan sessions uppgift"
ANNAN_SESSIONS_T224 = "- [ ] T224 En annan sessions uppgift till"


def test_krockande_id_ar_pr_ens_tillagda_id_som_finns_pa_main() -> None:
    pa_main = {
        TASKS_FIL: _tasks("- [X] T001 Första", "- [X] T192 Oförändrad uppgift", ANNAN_SESSIONS_T223)
    }
    assert skript.krockande_id(DIFF_MED_NYA_ID, pa_main) == ["T223"]


def test_krockande_id_namns_i_nummerordning() -> None:
    pa_main = {TASKS_FIL: _tasks(ANNAN_SESSIONS_T224, ANNAN_SESSIONS_T223)}
    assert skript.krockande_id(DIFF_MED_NYA_ID, pa_main) == ["T223", "T224"]


def test_nya_id_som_inte_finns_pa_main_krockar_inte() -> None:
    pa_main = {TASKS_FIL: _tasks("- [X] T001 Första", "- [X] T192 Oförändrad uppgift")}
    assert skript.krockande_id(DIFF_MED_NYA_ID, pa_main) == []


def test_andrad_rad_for_en_befintlig_uppgift_ar_ingen_krock() -> None:
    pa_main = {TASKS_FIL: _tasks("- [ ] T010 Oförändrad uppgift", "- [ ] T192 Gammal formulering")}
    assert skript.krockande_id(DIFF_MED_ANDRAD_RAD, pa_main) == []


DIFF_I_ANNAN_SPEC = f"""diff --git a/{ANNAN_TASKS_FIL} b/{ANNAN_TASKS_FIL}
--- a/{ANNAN_TASKS_FIL}
+++ b/{ANNAN_TASKS_FIL}
@@ -10,1 +10,2 @@
 - [ ] T236 Oförändrad uppgift
+- [ ] T223 Ny uppgift i en annan spec
"""

DIFF_SOM_FLYTTAR_TILL_ANNAN_SPEC = f"""diff --git a/{TASKS_FIL} b/{TASKS_FIL}
--- a/{TASKS_FIL}
+++ b/{TASKS_FIL}
@@ -360,2 +360,1 @@
 - [X] T192 Oförändrad uppgift
-- [ ] T223 Gammal formulering
diff --git a/{ANNAN_TASKS_FIL} b/{ANNAN_TASKS_FIL}
--- a/{ANNAN_TASKS_FIL}
+++ b/{ANNAN_TASKS_FIL}
@@ -10,1 +10,2 @@
 - [ ] T236 Oförändrad uppgift
+- [ ] T223 Ny formulering
"""

ANNAN_SPEC_PA_MAIN = _tasks("- [ ] T236 Oförändrad uppgift")


def test_samma_id_i_en_annan_specs_tasks_ar_en_krock() -> None:
    """Uppgifts-id är unika i hela repot (beslut R5)."""
    pa_main = {TASKS_FIL: _tasks(ANNAN_SESSIONS_T223), ANNAN_TASKS_FIL: ANNAN_SPEC_PA_MAIN}
    krockar = skript.krockande_id(DIFF_I_ANNAN_SPEC, pa_main)
    assert krockar == ["T223"]
    pr = skript.Pr(nummer=1, mergeable="MERGEABLE", etiketter=frozenset(), id_krockar=("T223",))
    assert skript.atgard(pr) == skript.Atgard.MARK
    assert "T223" in skript.kommentar(pr)


def test_rad_som_finns_ordagrant_i_en_annan_spec_pa_main_ar_ingen_krock() -> None:
    """Id-krocken gäller oförändrat mellan specar (beslut R5)."""
    pa_main = {
        TASKS_FIL: _tasks("- [X] T223 Ny uppgift i en annan spec"),
        ANNAN_TASKS_FIL: ANNAN_SPEC_PA_MAIN,
    }
    assert skript.krockande_id(DIFF_I_ANNAN_SPEC, pa_main) == []


def test_uppgift_som_flyttas_till_en_annan_spec_ar_ingen_krock() -> None:
    """En uppgift som formuleras om är ingen krock, också mellan specar."""
    pa_main = {
        TASKS_FIL: _tasks("- [X] T192 Oförändrad uppgift", "- [ ] T223 Gammal formulering"),
        ANNAN_TASKS_FIL: ANNAN_SPEC_PA_MAIN,
    }
    assert skript.krockande_id(DIFF_SOM_FLYTTAR_TILL_ANNAN_SPEC, pa_main) == []


def test_tillagd_rad_som_redan_finns_ordagrant_pa_main_ar_ingen_krock() -> None:
    """En staplad PR vars bas har squash-mergats har kvar basens rader i diffen (beslut R5)."""
    pa_main = {TASKS_FIL: _tasks("- [ ] T223 Ny uppgift", "- [ ] T224 Ny uppgift till")}
    assert skript.krockande_id(DIFF_MED_NYA_ID, pa_main) == []


def test_tillagd_rad_som_ar_avbockad_pa_main_med_samma_text_ar_ingen_krock() -> None:
    """*Bocka av* kan ha bockat av basens rader efter merge (beslut R5)."""
    pa_main = {TASKS_FIL: _tasks("- [X] T223 Ny uppgift", "- [x] T224 Ny uppgift till")}
    assert skript.krockande_id(DIFF_MED_NYA_ID, pa_main) == []


def test_tillagd_rad_med_samma_id_men_annan_text_pa_main_ar_en_krock() -> None:
    pa_main = {TASKS_FIL: _tasks("- [ ] T223 Ny uppgift", ANNAN_SESSIONS_T224)}
    assert skript.krockande_id(DIFF_MED_NYA_ID, pa_main) == ["T224"]


def test_pr_utan_angivna_id_krockar_har_inga() -> None:
    assert _pr(1, "MERGEABLE").id_krockar == ()


@pytest.mark.parametrize("mergeable", ["MERGEABLE", "CONFLICTING", "UNKNOWN"])
def test_id_krock_utan_etikett_far_etikett_och_kommentar(mergeable: str) -> None:
    assert skript.atgard(_pr_med_krock(mergeable)) == skript.Atgard.MARK


@pytest.mark.parametrize("mergeable", ["MERGEABLE", "CONFLICTING", "UNKNOWN"])
def test_id_krock_med_etikett_behaller_etiketten(mergeable: str) -> None:
    assert skript.atgard(_pr_med_krock(mergeable, (ETIKETT,))) == skript.Atgard.INGEN


def test_kommentaren_vid_id_krock_namnger_id_na() -> None:
    kommentar = skript.kommentar(_pr_med_krock("MERGEABLE"))
    assert "T223" in kommentar
    assert "T224" in kommentar


def test_kommentaren_vid_bara_textkonflikt_ar_den_vanliga() -> None:
    assert skript.kommentar(_pr(1, "CONFLICTING")) == skript.KOMMENTAR


def test_textkonflikt_och_id_krock_ger_en_enda_kommentar() -> None:
    kommentar = skript.kommentar(_pr_med_krock("CONFLICTING"))
    assert skript.KOMMENTAR in kommentar
    assert "T223, T224" in kommentar


def test_korning_for_en_pr_ror_bara_den_pr_en() -> None:
    pr_lista = [_pr(1, "CONFLICTING"), _pr(2, "MERGEABLE", (ETIKETT,))]
    assert skript.valj_pr(pr_lista, 2) == [pr_lista[1]]


def test_korning_efter_push_till_main_ror_alla_pr() -> None:
    pr_lista = [_pr(1, "CONFLICTING"), _pr(2, "MERGEABLE")]
    assert skript.valj_pr(pr_lista, None) == pr_lista


def test_tomt_nummer_betyder_alla_pr() -> None:
    assert skript.las_nummer([""]) is None
    assert skript.las_nummer([]) is None
    assert skript.las_nummer(["51"]) == 51


# --- Hela körningen, med ett påhittat `gh` och `main` utcheckad i `tmp_path` ---

SATT_ETIKETTEN = ["pr", "edit", "1", "--add-label", "konflikt"]
TA_BORT_ETIKETTEN = ["pr", "edit", "1", "--remove-label", "konflikt"]


def _i_listan(nummer: int, mergeable: str, *etiketter: str) -> dict[str, object]:
    """PR:en som `gh pr list` visar den."""
    namnen = [{"name": namn} for namn in etiketter]
    return {"number": nummer, "mergeable": mergeable, "labels": namnen}


def _svaren(*pr_lista: dict[str, object]) -> dict[str, str]:
    """Svaren på alla kommandon, med en tom diff för varje PR."""
    return {
        "label create": "",
        "pr list": json.dumps(pr_lista),
        "pr diff": "",
        "pr edit": "",
        "pr comment": "",
    }


def _kor(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, svaren: dict[str, str], *argument: str
) -> FalsktGh:
    """Kör skriptet i en katalog där `main` har T223, utan att vänta mellan försöken."""
    tasks = tmp_path / TASKS_FIL
    tasks.parent.mkdir(parents=True)
    tasks.write_text(_tasks(ANNAN_SESSIONS_T223), encoding="utf-8")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(sys, "argv", ["konflikter.py", *argument])
    monkeypatch.setattr(skript.time, "sleep", lambda _sekunder: None)
    gh = lagg_gh_i_path(monkeypatch, tmp_path, svaren)
    skript.main()
    return gh


def _andringarna(gh: FalsktGh) -> list[list[str]]:
    """Kommandona som ändrar en PR, i ordning."""
    return [anropet for anropet in gh.anropen("pr") if anropet[1] not in ("list", "diff")]


def test_korningen_satter_etiketten_och_kommenterar_vid_konflikt(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    gh = _kor(monkeypatch, tmp_path, _svaren(_i_listan(1, "CONFLICTING")))
    kommentaren = ["pr", "comment", "1", "--body", skript.KOMMENTAR]
    assert _andringarna(gh) == [SATT_ETIKETTEN, kommentaren]


def test_korningen_tar_bort_etiketten_utan_kommentar_nar_konflikten_ar_lost(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    gh = _kor(monkeypatch, tmp_path, _svaren(_i_listan(1, "MERGEABLE", "konflikt")))
    assert _andringarna(gh) == [TA_BORT_ETIKETTEN]


def test_korningen_andrar_inget_nar_etiketten_redan_stammer(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    pr_lista = [_i_listan(1, "CONFLICTING", "konflikt"), _i_listan(2, "MERGEABLE")]
    assert _andringarna(_kor(monkeypatch, tmp_path, _svaren(*pr_lista))) == []


def test_korningen_skapar_etiketten_och_hamtar_de_oppna_pr_erna(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """`--force` gör att kommandot lyckas också när etiketten redan finns i repot."""
    gh = _kor(monkeypatch, tmp_path, _svaren())
    (skapad,) = gh.anropen("label", "create", "konflikt")
    assert "--force" in skapad
    falten = "number,mergeable,labels"
    assert gh.anropen("pr") == [["pr", "list", "--state", "open", "--json", falten]]


def test_korningen_med_ett_nummer_ror_bara_den_pr_en(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    pr_lista = [_i_listan(1, "MERGEABLE", "konflikt"), _i_listan(2, "CONFLICTING")]
    gh = _kor(monkeypatch, tmp_path, _svaren(*pr_lista), "1")
    assert _andringarna(gh) == [TA_BORT_ETIKETTEN]


def test_korningen_markerar_en_id_krock_ur_pr_ens_diff(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    pr_lista = [_i_listan(1, "MERGEABLE"), _i_listan(2, "MERGEABLE")]
    svaren = {"pr diff 1": DIFF_MED_NYA_ID, **_svaren(*pr_lista)}
    etiketten, kommentaren = _andringarna(_kor(monkeypatch, tmp_path, svaren))
    assert etiketten == SATT_ETIKETTEN
    assert kommentaren[:3] == ["pr", "comment", "1"]
    assert "T223" in kommentaren[-1]


def test_korningen_fortsatter_med_en_varning_nar_diffen_inte_gar_att_hamta(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    svaren = _svaren(_i_listan(1, "CONFLICTING"))
    del svaren["pr diff"]
    assert SATT_ETIKETTEN in _andringarna(_kor(monkeypatch, tmp_path, svaren))
    assert "Varning: #1" in capsys.readouterr().err


def test_korningen_fragar_igen_medan_laget_ar_okant_och_andrar_sedan_inget(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    gh = _kor(monkeypatch, tmp_path, _svaren(_i_listan(1, "UNKNOWN", "konflikt")))
    assert len(gh.anropen("pr", "list")) == skript.FORSOK
    assert _andringarna(gh) == []
