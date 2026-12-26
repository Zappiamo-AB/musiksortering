# Budgeten och mejlkanalen i rotmodulen infra/fakturering/ (T055, R13 punkt 4, 5 och 7).
#
# Körs från repots rot med
#   tofu -chdir=infra/fakturering test -test-directory=../../tests/infra/fakturering
# Providern är mockad, så inget anrop går till GCP. Värdena nedan är påhittade.

mock_provider "google" {}

variables {
  faktureringskonto = "000000-AAAAAA-BBBBBB"
  projektnummer     = ["111111111111", "222222222222"]
  kanalprojekt      = "exempel-prod"
  gruppadress       = "larm@example.com"
}

run "budgeten_ligger_pa_faktureringskontot" {
  assert {
    condition     = google_billing_budget.manad.billing_account == "000000-AAAAAA-BBBBBB"
    error_message = "Budgeten ska ligga på faktureringskontot i variabeln faktureringskonto (R13 punkt 4)."
  }
}

run "budgeten_ar_10_kr_per_manad" {
  assert {
    condition     = google_billing_budget.manad.amount[0].specified_amount[0].currency_code == "SEK"
    error_message = "Budgetens valuta ska vara SEK (R13 punkt 4)."
  }

  assert {
    condition     = google_billing_budget.manad.amount[0].specified_amount[0].units == "10"
    error_message = "Budgetens belopp ska vara 10 kr (R13 punkt 4)."
  }
}

run "larmet_galler_50_och_100_procent_av_faktisk_kostnad" {
  assert {
    condition = toset([
      for regel in google_billing_budget.manad.threshold_rules : regel.threshold_percent
    ]) == toset([0.5, 1.0])
    error_message = "Budgeten ska ha gränserna 50 % och 100 % (R13 punkt 4)."
  }

  assert {
    condition     = length(google_billing_budget.manad.threshold_rules) == 2
    error_message = "Budgeten ska ha exakt två gränser (R13 punkt 4)."
  }

  assert {
    condition = alltrue([
      for regel in google_billing_budget.manad.threshold_rules : regel.spend_basis == "CURRENT_SPEND"
    ])
    error_message = "Gränserna ska gälla den faktiska kostnaden, CURRENT_SPEND (R13 punkt 4)."
  }
}

run "budgeten_omfattar_bada_projekten" {
  assert {
    condition = toset(google_billing_budget.manad.budget_filter[0].projects) == toset([
      "projects/111111111111",
      "projects/222222222222",
    ])
    error_message = "Budgetens filter ska omfatta båda projekten, och bara dem (R13 punkt 4)."
  }
}

run "mejlkanalen_gar_till_gruppadressen_i_prod_projektet" {
  assert {
    condition     = google_monitoring_notification_channel.larm.type == "email"
    error_message = "Kanalen ska vara en mejlkanal (R13 punkt 5)."
  }

  assert {
    condition     = google_monitoring_notification_channel.larm.labels["email_address"] == "larm@example.com"
    error_message = "Kanalen ska skicka till gruppadressen i variabeln gruppadress (R13 punkt 5)."
  }

  assert {
    condition     = google_monitoring_notification_channel.larm.project == "exempel-prod"
    error_message = "Kanalen ska ligga i prod-projektet i variabeln kanalprojekt (R13 punkt 4)."
  }
}

run "larmet_gar_till_kanalen_och_faktureringsadministratorerna" {
  assert {
    condition = tolist(google_billing_budget.manad.all_updates_rule[0].monitoring_notification_channels) == tolist([
      google_monitoring_notification_channel.larm.id,
    ])
    error_message = "Budgetens larm ska gå till mejlkanalen och bara den (R13 punkt 5)."
  }

  assert {
    condition     = google_billing_budget.manad.all_updates_rule[0].disable_default_iam_recipients == false
    error_message = "Faktureringsadministratörerna ska också få larmet (R13 punkt 5)."
  }
}
