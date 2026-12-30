# Jobbet, dess tjänstekonto, API:erna, schemat och larmpolicyn i rotmodulen infra/sortering/ (T139,
# T061, T080, T081, T177 och T194, R14 punkt 1 och R13 punkt 7 i 001-arbetssatt, R15 punkt 1–4, 7
# och 9–11, R19 punkt 4 och R24 punkt 3, 4, 11 och 13 i 002-sortering).
#
# Körs från repots rot med
#   tofu -chdir=infra/sortering test -test-directory=../../tests/infra/sortering
# Providern är mockad, så inget anrop går till GCP. Värdena nedan är påhittade.
#
# Att API:erna slås på före kontot prövas i tests/unit/test_infra_tjanstekontot.py, eftersom
# beroendena inte syns i en körning med mockad provider. Att modulen inte har något annat schema, och
# att cron-uttrycket byggs ur config/sortering/installningar.json, prövas i
# tests/unit/test_infra_jobbet.py, eftersom ett prov här bara ser de resurser och värden det nämner.
# Där prövas också att samma värde i koden styr spärren och pausen.

mock_provider "google" {
  mock_resource "google_service_account" {
    defaults = {
      email = "sortering-jobb@exempel-test.iam.gserviceaccount.com"
    }
  }

  # Bara schemat läser jobbets id, och det finns bara i prod.
  mock_resource "google_cloud_run_v2_job" {
    defaults = {
      id = "projects/exempel-prod/locations/europe-north2/jobs/sortering"
    }
  }
}

variables {
  projekt     = "exempel-test"
  miljo       = "test"
  delad_enhet = "exempel-enhet"
  container   = "europe-north2-docker.pkg.dev/exempel-test/sortering/sortering@sha256:0000000000000000000000000000000000000000000000000000000000000000"
  larmkanal   = "projects/exempel-test/notificationChannels/1234567890"

  # En likhet i larmets filter: typen eller etiketten på måttet eller resursen, och värdet.
  filterdel = "(resource|metric)\\.(?:labels?\\.)?([a-z_]+)\\s*=\\s*\"([^\"]*)\""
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
      SORTERING   = "pa"
    }
    error_message = "Jobbet i test ska ha DELAD_ENHET och GCP_PROJEKT från variablerna, GCP_REGION europe-north2 och SORTERING pa, och bara dem (contracts/konfiguration.md, Miljövariabler på jobbet)."
  }
}

# Spärren gäller också en körning för hand, som pausen i schemat inte gör. Bara en begränsad körning
# släpps fram före T104 (R15 punkt 11).
run "sorteringen_ar_begransad_i_prod" {
  variables {
    projekt = "exempel-prod"
    miljo   = "prod"
  }

  assert {
    condition = {
      for variabel in google_cloud_run_v2_job.sortering.template[0].template[0].containers[0].env : variabel.name => variabel.value
      } == {
      DELAD_ENHET = "exempel-enhet"
      GCP_PROJEKT = "exempel-prod"
      GCP_REGION  = "europe-north2"
      SORTERING   = "begransad"
    }
    error_message = "Jobbet i prod ska ha SORTERING begransad tills T104, och i övrigt samma variabler som i test (R15 punkt 10 och 11)."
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

run "en_tom_larmkanal_underkanns" {
  command = plan

  variables {
    larmkanal = ""
  }

  expect_failures = [var.larmkanal]
}

run "en_okand_miljo_underkanns" {
  command = plan

  variables {
    miljo = "annan"
  }

  expect_failures = [var.miljo]
}

run "test_har_inget_schema" {
  assert {
    condition     = length(google_cloud_scheduler_job.sortering) == 0
    error_message = "Testmiljön ska inte ha något schema (R15 punkt 1, R24 punkt 13)."
  }
}

run "schemat_i_prod_ar_pausat" {
  variables {
    projekt = "exempel-prod"
    miljo   = "prod"
  }

  assert {
    condition     = length(google_cloud_scheduler_job.sortering) == 1
    error_message = "Prod ska ha ett schema (R15 punkt 1, R24 punkt 13)."
  }

  assert {
    condition     = one(google_cloud_scheduler_job.sortering).paused == true
    error_message = "Schemat i prod ska vara pausat tills T104 (R15 punkt 9)."
  }
}

run "schemat_i_prod_kor_var_10_e_minut_utom_mellan_03_och_07_svensk_tid" {
  variables {
    projekt = "exempel-prod"
    miljo   = "prod"
  }

  assert {
    condition     = one(google_cloud_scheduler_job.sortering).schedule == "*/10 0-2,7-23 * * *"
    error_message = "Cron-uttrycket ska vara */10 0-2,7-23 * * * (R15 punkt 1)."
  }

  assert {
    condition     = one(google_cloud_scheduler_job.sortering).time_zone == "Europe/Stockholm"
    error_message = "Schemat ska ha tidszonen Europe/Stockholm, så att sommartiden följer med (R15 punkt 1)."
  }
}

run "schemat_i_prod_startar_jobbet_som_kontot_sortering_schema_utan_omforsok" {
  variables {
    projekt = "exempel-prod"
    miljo   = "prod"
  }

  assert {
    condition     = one(google_cloud_scheduler_job.sortering).name == "sortering" && one(google_cloud_scheduler_job.sortering).project == "exempel-prod"
    error_message = "Schemat ska heta sortering och ligga i prod-projektet (R24 punkt 13)."
  }

  assert {
    condition     = one(google_cloud_scheduler_job.sortering).region == "europe-west1"
    error_message = "Schemat ska ligga i europe-west1 (R24 punkt 13)."
  }

  assert {
    condition     = one(one(google_cloud_scheduler_job.sortering).http_target).http_method == "POST"
    error_message = "Schemat ska anropa jobbet med POST (R24 punkt 13)."
  }

  assert {
    condition     = one(one(google_cloud_scheduler_job.sortering).http_target).uri == "https://run.googleapis.com/v2/projects/exempel-prod/locations/europe-north2/jobs/sortering:run"
    error_message = "Schemat ska anropa :run på jobbet sortering i prod-projektet (R24 punkt 13)."
  }

  assert {
    condition     = one(one(one(google_cloud_scheduler_job.sortering).http_target).oauth_token).service_account_email == "sortering-schema@exempel-prod.iam.gserviceaccount.com"
    error_message = "Schemat ska starta jobbet med oauth_token för kontot sortering-schema (R15 punkt 7, R24 punkt 13)."
  }

  assert {
    condition = alltrue([
      for omforsok in one(google_cloud_scheduler_job.sortering).retry_config : omforsok.retry_count == 0
    ])
    error_message = "Schemat ska inte göra några omförsök (R15 punkt 4)."
  }
}

run "larmet_i_test_galler_jobbets_misslyckade_korningar" {
  assert {
    condition     = length(google_monitoring_alert_policy.korningen.conditions) == 1
    error_message = "Larmpolicyn ska ha ett villkor (R19 punkt 4)."
  }

  assert {
    condition = {
      for likhet in regexall(var.filterdel, one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).filter) :
      "${likhet[0]}.${likhet[1]}" => likhet[2]
      } == {
      "resource.type"     = "cloud_run_job"
      "resource.job_name" = "sortering"
      "metric.type"       = "run.googleapis.com/job/completed_execution_count"
      "metric.result"     = "failed"
    }
    error_message = "Larmet ska gälla måttet completed_execution_count för jobbet sortering, med result lika med failed (R19 punkt 4)."
  }

  assert {
    condition = replace(
      replace(one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).filter, "/${var.filterdel}/", ""),
      "/\\s|AND/", ""
    ) == ""
    error_message = "Larmets filter ska bara bestå av likheter förenade med AND, så att provet täcker hela filtret (R19 punkt 4)."
  }

  assert {
    condition     = one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).comparison == "COMPARISON_GT" && coalesce(one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).threshold_value, 0) == 0
    error_message = "En enda misslyckad körning ska ge larmet, alltså fler än 0 (FR-024, R19 punkt 4)."
  }
}

run "larmet_i_test_summerar_felen_under_tva_intervall_och_vantar_inte" {
  assert {
    condition     = one(one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).aggregations).alignment_period == "1200s"
    error_message = "Larmet ska räkna felen under de senaste 20 minuterna, två intervall, 1200s (R19 punkt 4)."
  }

  assert {
    condition     = one(one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).aggregations).per_series_aligner == "ALIGN_SUM"
    error_message = "Larmet ska summera felen i fönstret, ALIGN_SUM (R19 punkt 4)."
  }

  assert {
    condition     = one(one(google_monitoring_alert_policy.korningen.conditions).condition_threshold).duration == "0s"
    error_message = "Ett enda fel ska ge larmet utan väntan, duration 0s (R19 punkt 4)."
  }
}

run "larmet_i_test_stangs_efter_30_minuter_och_mejlar_bara_nar_det_oppnas" {
  assert {
    condition     = one(google_monitoring_alert_policy.korningen.alert_strategy).auto_close == "1800s"
    error_message = "Incidenten ska stängas 30 minuter efter det sista felet, auto_close 1800s (R19 punkt 4)."
  }

  assert {
    condition     = join(",", coalesce(one(google_monitoring_alert_policy.korningen.alert_strategy).notification_prompts, [])) == "OPENED"
    error_message = "Mejl ska bara skickas när incidenten öppnas, inte när den stängs (R19 punkt 4)."
  }
}

run "larmet_i_test_gar_till_mejlkanalen_i_variabeln_larmkanal" {
  assert {
    condition     = google_monitoring_alert_policy.korningen.project == "exempel-test" && google_monitoring_alert_policy.korningen.enabled != false
    error_message = "Larmpolicyn ska finnas i test-projektet och vara påslagen (R19 punkt 4, R24 punkt 13)."
  }

  assert {
    condition     = join(",", google_monitoring_alert_policy.korningen.notification_channels) == "projects/exempel-test/notificationChannels/1234567890"
    error_message = "Larmet ska gå till mejlkanalen i variabeln larmkanal och bara den (R19 punkt 4, R24 punkt 13)."
  }
}

run "larmet_i_prod_gar_till_mejlkanalen_i_variabeln_larmkanal" {
  variables {
    projekt   = "exempel-prod"
    miljo     = "prod"
    larmkanal = "projects/exempel-prod/notificationChannels/9876543210"
  }

  assert {
    condition     = google_monitoring_alert_policy.korningen.project == "exempel-prod" && google_monitoring_alert_policy.korningen.enabled != false
    error_message = "Larmpolicyn ska finnas i prod-projektet och vara påslagen (R19 punkt 4, R24 punkt 13)."
  }

  assert {
    condition     = join(",", google_monitoring_alert_policy.korningen.notification_channels) == "projects/exempel-prod/notificationChannels/9876543210"
    error_message = "Larmet ska gå till mejlkanalen i variabeln larmkanal och bara den (R19 punkt 4, R24 punkt 13)."
  }
}
