# Jobbets tjänstekonto, utan nycklar. Jobbet får sina uppgifter från kontot som knyts till det i
# Cloud Run (R1, R14 punkt 1 och 2). Jobbet läggs till här i T064.

locals {
  # iam krävs för att skapa kontot, drive för jobbets anrop (R14 punkt 1).
  api = toset(["iam.googleapis.com", "drive.googleapis.com"])
}

resource "google_project_service" "api" {
  for_each = local.api

  project = var.projekt
  service = each.value

  # Andra resurser i projektet kan bero på API:erna (R14 punkt 1).
  disable_on_destroy = false
}

resource "google_service_account" "jobb" {
  project      = var.projekt
  account_id   = "sortering-jobb"
  display_name = "Musiksorteringens jobb"
  description  = "Kör sorteringen i Cloud Run. Medlem i den delade enheten som Innehållshanterare (R14)."

  depends_on = [google_project_service.api]
}
