# Jobbets tjänstekonto och API:erna i rotmodulen infra/sortering/ (T139, R14 punkt 1, R13 punkt 7).
#
# Körs från repots rot med
#   tofu -chdir=infra/sortering test -test-directory=../../tests/infra/sortering
# Providern är mockad, så inget anrop går till GCP. Värdena nedan är påhittade.
#
# Att API:erna slås på före kontot prövas i tests/unit/test_infra_tjanstekontot.py, eftersom
# beroendena inte syns i en körning med mockad provider.

mock_provider "google" {}

variables {
  projekt = "exempel-test"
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
