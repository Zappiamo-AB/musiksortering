# Jobbet i Cloud Run och dess tjänstekonto, utan nycklar. Jobbet får sina uppgifter från kontot som
# knyts till det (R1, R14 punkt 1 och 2 i 001-arbetssatt). Registret, API:erna för Cloud Run och
# rollerna för CI ligger i infra/ci/ (R24 punkt 1 och 2 i 002-sortering).

locals {
  # iam krävs för att skapa kontot, drive för jobbets anrop (R14 punkt 1).
  api = toset(["iam.googleapis.com", "drive.googleapis.com"])

  region = "europe-north2"

  # contracts/konfiguration.md, Miljövariabler på jobbet. Cloud Run sätter resten.
  miljovariabler = {
    DELAD_ENHET = var.delad_enhet
    GCP_PROJEKT = var.projekt
    GCP_REGION  = local.region
  }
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

# Bara CI skapar och ändrar jobbet. Cloud Run sparar adressen till den som gjorde det, och
# tofu plan kan skriva ut den i den publika loggen (R24 punkt 3). Inget schema (R15 punkt 1).
resource "google_cloud_run_v2_job" "sortering" {
  project  = var.projekt
  location = local.region
  name     = "sortering"

  # CI:s roll får också radera jobb (R24 punkt 3).
  deletion_protection = true

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.jobb.email
      max_retries     = 0
      timeout         = "540s" # 9 minuter, under schemats intervall (R15 punkt 3)

      containers {
        image = var.container

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        dynamic "env" {
          for_each = local.miljovariabler

          content {
            name  = env.key
            value = env.value
          }
        }
      }
    }
  }
}
