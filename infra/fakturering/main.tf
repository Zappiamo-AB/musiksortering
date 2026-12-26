# En gemensam budget för test och prod, med larm till en gruppadress (R13 punkt 4 och 5).

locals {
  belopp_kr = "10"
  valuta    = "SEK"
  granser   = [0.5, 1.0]
}

resource "google_monitoring_notification_channel" "larm" {
  project      = var.kanalprojekt
  display_name = "Budgetlarm för Musiksortering"
  type         = "email"

  labels = {
    email_address = var.gruppadress
  }
}

resource "google_billing_budget" "manad" {
  billing_account = var.faktureringskonto
  display_name    = "Musiksortering"

  budget_filter {
    projects = [for nummer in var.projektnummer : "projects/${nummer}"]
  }

  amount {
    specified_amount {
      currency_code = local.valuta
      units         = local.belopp_kr
    }
  }

  dynamic "threshold_rules" {
    for_each = local.granser
    content {
      threshold_percent = threshold_rules.value
      spend_basis       = "CURRENT_SPEND"
    }
  }

  # Faktureringsadministratörerna får larmet också (R13 punkt 5).
  all_updates_rule {
    monitoring_notification_channels = [google_monitoring_notification_channel.larm.id]
    disable_default_iam_recipients   = false
  }
}
