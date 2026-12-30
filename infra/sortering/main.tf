# Jobbet i Cloud Run och dess tjänstekonto, utan nycklar. Jobbet får sina uppgifter från kontot som
# knyts till det (R1, R14 punkt 1 och 2 i 001-arbetssatt). Här ligger också schemat i prod och
# larmet. Registret, API:erna för Cloud Run, rollerna för CI, schemats konto, revisionsloggen och
# mejlkanalen ligger i infra/ci/ (R24 punkt 1, 2 och 11 i 002-sortering).

locals {
  # iam krävs för att skapa kontot, drive för jobbets anrop (R14 punkt 1).
  api = toset(["iam.googleapis.com", "drive.googleapis.com"])

  region = "europe-north2"

  # Startar sorteringen i prod: släpper spärren och pausen i schemat (R15 punkt 9 och 10). Ändras till
  # true i T104, i en egen PR som ägaren mergar. Fram till dess släpper prod bara fram en begränsad
  # körning, som ägaren startar för hand (R15 punkt 11). Testmiljön är inte spärrad.
  sorteringen_startad = false

  # contracts/konfiguration.md, Miljövariabler på jobbet. Cloud Run sätter resten.
  miljovariabler = {
    DELAD_ENHET = var.delad_enhet
    GCP_PROJEKT = var.projekt
    GCP_REGION  = local.region
    SORTERING   = var.miljo == "test" || local.sorteringen_startad ? "pa" : "begransad"
  }

  # Schemat står bara i konfigurationen, och cron-uttrycket byggs ur den (R15 punkt 1). Kontrollen av
  # konfigurationen kräver hela timmar.
  schema     = jsondecode(file("${path.module}/../../config/sortering/installningar.json")).schema
  paus_fran  = parseint(split(":", local.schema.pausFran)[0], 10)
  paus_till  = parseint(split(":", local.schema.pausTill)[0], 10)
  cron       = "*/${local.schema.intervallMinuter} 0-${local.paus_fran - 1},${local.paus_till}-23 * * *"
  har_schema = var.miljo == "prod"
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
# tofu plan kan skriva ut den i den publika loggen (R24 punkt 3).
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

# Bara i prod: röktestet och provkörningarna startar jobbet i test (R15 punkt 1). Cloud Scheduler
# finns inte i jobbets region (R1). Kontot skapas i infra/ci/ (R15 punkt 7).
resource "google_cloud_scheduler_job" "sortering" {
  count = local.har_schema ? 1 : 0

  project     = var.projekt
  region      = "europe-west1"
  name        = "sortering"
  description = "Startar jobbet sortering (R15)."
  schedule    = local.cron
  time_zone   = local.schema.tidszon

  # Pausat tills T104 (R15 punkt 9).
  paused = !local.sorteringen_startad

  # En missad körning tas av nästa, så inga omförsök (R15 punkt 4).
  retry_config {
    retry_count = 0
  }

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/${google_cloud_run_v2_job.sortering.id}:run"

    oauth_token {
      service_account_email = "sortering-schema@${var.projekt}.iam.gserviceaccount.com"
    }
  }
}

# Larmet när en körning misslyckas (FR-024, R19 punkt 4). Måttet fångar också en körning som dör innan
# den hinner logga.
resource "google_monitoring_alert_policy" "korningen" {
  project      = var.projekt
  display_name = "Musiksorteringens körning misslyckades (${var.miljo})"
  combiner     = "OR"

  conditions {
    display_name = "En körning av jobbet sortering misslyckades"

    condition_threshold {
      filter = join(" AND ", [
        "resource.type = \"cloud_run_job\"",
        "resource.labels.job_name = \"${google_cloud_run_v2_job.sortering.name}\"",
        "metric.type = \"run.googleapis.com/job/completed_execution_count\"",
        "metric.labels.result = \"failed\"",
      ])
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"

      # Två intervall, så att fel i varje körning håller samma incident öppen (R19 punkt 4).
      aggregations {
        alignment_period   = "${2 * local.schema.intervallMinuter * 60}s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }

  # Lyckade körningar syns inte i filtret. Utan auto_close är incidenten öppen i 7 dagar efter det sista
  # felet, och ett nytt fel under tiden ger inget mejl. 30 minuter är det lägsta (R19 punkt 4).
  alert_strategy {
    auto_close           = "1800s"
    notification_prompts = ["OPENED"]
  }

  notification_channels = [var.larmkanal]
}
