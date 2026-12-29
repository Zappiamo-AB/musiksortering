# Jobbet, dess tjänstekonto och API:erna i rotmodulen infra/sortering/ (T139 och T061, R14 punkt 1
# och R13 punkt 7 i 001-arbetssatt, R15 punkt 2 och 3 och R24 punkt 3 och 4 i 002-sortering).
#
# Körs från repots rot med
#   tofu -chdir=infra/sortering test -test-directory=../../tests/infra/sortering
# Providern är mockad, så inget anrop går till GCP. Värdena nedan är påhittade.
#
# Att API:erna slås på före kontot prövas i tests/unit/test_infra_tjanstekontot.py, eftersom
# beroendena inte syns i en körning med mockad provider. Att modulen inte har något schema prövas
# i tests/unit/test_infra_jobbet.py, eftersom ett prov här bara ser de resurser det nämner.

mock_provider "google" {
  mock_resource "google_service_account" {
    defaults = {
      email = "sortering-jobb@exempel-test.iam.gserviceaccount.com"
    }
  }
}

variables {
  projekt     = "exempel-test"
  delad_enhet = "exempel-enhet"
  container   = "europe-north2-docker.pkg.dev/exempel-test/sortering/sortering@sha256:0000000000000000000000000000000000000000000000000000000000000000"
}

run "tjanstekontot_heter_sortering_jobb_i_miljons_projekt" {
  assert {
    condition     = google_service_account.jobb.account_id == "sortering-jobb"
    error_message = "Tjänstekontot ska heta sortering-jobb (R14 punkt 1)."
  }

  assert {
    condition     = google_service_account.jobb.project == "exempel-test"
    error_message = "Tjänstekontot ska ligga i miljöns projekt i variabeln projekt (R14 punkt 1)."
  }
}

run "iam_och_drive_ar_paslagna_i_miljons_projekt" {
  assert {
    condition     = toset(keys(google_project_service.api)) == toset(["iam.googleapis.com", "drive.googleapis.com"])
    error_message = "Modulen ska slå på iam.googleapis.com och drive.googleapis.com, och bara dem (R14 punkt 1)."
  }

  assert {
    condition = alltrue([
      for namn, tjanst in google_project_service.api : tjanst.service == namn
    ])
    error_message = "Varje API ska slås på med sitt eget namn (R14 punkt 1)."
  }

  assert {
    condition = alltrue([
      for tjanst in google_project_service.api : tjanst.project == "exempel-test"
    ])
    error_message = "API:erna ska slås på i miljöns projekt i variabeln projekt (R14 punkt 1)."
  }
}

run "api_erna_stangs_inte_av_vid_destroy" {
  assert {
    condition = alltrue([
      for tjanst in google_project_service.api : tjanst.disable_on_destroy == false
    ])
    error_message = "Inget API ska stängas av vid tofu destroy, eftersom andra resurser kan bero på dem (R14 punkt 1)."
  }
}

run "jobbet_heter_sortering_i_miljons_projekt_och_regionen" {
  assert {
    condition     = google_cloud_run_v2_job.sortering.name == "sortering"
    error_message = "Jobbet ska heta sortering (R24 punkt 3)."
  }

  assert {
    condition     = google_cloud_run_v2_job.sortering.project == "exempel-test"
    error_message = "Jobbet ska ligga i miljöns projekt i variabeln projekt (R24 punkt 3)."
  }

  assert {
    condition     = google_cloud_run_v2_job.sortering.location == "europe-north2"
    error_message = "Jobbet ska ligga i europe-north2 (R24 punkt 4, contracts/konfiguration.md)."
  }
}

run "jobbet_har_en_vcpu_och_512_mib" {
  assert {
    condition     = length(google_cloud_run_v2_job.sortering.template[0].template[0].containers) == 1
    error_message = "Jobbet ska ha en container (R15 punkt 2)."
  }

  assert {
    condition     = contains(["1", "1000m"], google_cloud_run_v2_job.sortering.template[0].template[0].containers[0].resources[0].limits["cpu"])
    error_message = "Jobbet ska ha 1 vCPU (R15 punkt 2)."
  }

  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].template[0].containers[0].resources[0].limits["memory"] == "512Mi"
    error_message = "Jobbet ska ha 512 MiB minne (R15 punkt 2)."
  }
}

run "jobbet_kor_en_uppgift_utan_omforsok" {
  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].task_count == 1
    error_message = "Jobbet ska ha en uppgift, tasks 1 (R15 punkt 2)."
  }

  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].parallelism == 1
    error_message = "Jobbet ska ha parallelism 1 (R15 punkt 2)."
  }

  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].template[0].max_retries == 0
    error_message = "Jobbet ska ha maxRetries 0 (R15 punkt 2)."
  }
}

run "jobbets_tidsgrans_ar_9_minuter" {
  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].template[0].timeout == "540s"
    error_message = "Jobbets tidsgräns ska vara 9 minuter, 540s (R15 punkt 3)."
  }
}

run "jobbet_kor_som_kontot_sortering_jobb" {
  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].template[0].service_account == "sortering-jobb@exempel-test.iam.gserviceaccount.com"
    error_message = "Jobbet ska köra som tjänstekontot sortering-jobb (R14 punkt 1, R24 punkt 3)."
  }
}

run "jobbet_ar_skyddat_mot_borttagning" {
  assert {
    condition     = google_cloud_run_v2_job.sortering.deletion_protection == true
    error_message = "deletion_protection ska vara på, eftersom CI:s roll får radera jobb (R24 punkt 3)."
  }
}

run "jobbet_kor_containern_i_variabeln_container" {
  assert {
    condition     = google_cloud_run_v2_job.sortering.template[0].template[0].containers[0].image == var.container
    error_message = "Jobbet ska köra containern i variabeln container, med dess digest (R24 punkt 6)."
  }
}

# CLOUD_RUN_JOB och CLOUD_RUN_EXECUTION sätts av Cloud Run och ska inte stå i modulen.
run "jobbet_har_miljovariablerna_i_kontraktet" {
  assert {
    condition = {
      for variabel in google_cloud_run_v2_job.sortering.template[0].template[0].containers[0].env : variabel.name => variabel.value
      } == {
      DELAD_ENHET = "exempel-enhet"
      GCP_PROJEKT = "exempel-test"
      GCP_REGION  = "europe-north2"
    }
    error_message = "Jobbet ska ha DELAD_ENHET och GCP_PROJEKT från variablerna och GCP_REGION europe-north2, och bara dem (contracts/konfiguration.md, Miljövariabler på jobbet)."
  }
}

# GitHub ger en tom sträng för en hemlighet som saknas (R24 punkt 4).
run "en_tom_delad_enhet_underkanns" {
  command = plan

  variables {
    delad_enhet = ""
  }

  expect_failures = [var.delad_enhet]
}

run "ett_tomt_projekt_underkanns" {
  command = plan

  variables {
    projekt = ""
  }

  expect_failures = [var.projekt]
}

run "en_tom_container_underkanns" {
  command = plan

  variables {
    container = ""
  }

  expect_failures = [var.container]
}

# En tagg kan flyttas till ett annat innehåll, så jobbet får containern med dess digest (R24 punkt 6).
run "en_container_utan_digest_underkanns" {
  command = plan

  variables {
    container = "europe-north2-docker.pkg.dev/exempel-test/sortering/sortering:exempel"
  }

  expect_failures = [var.container]
}
