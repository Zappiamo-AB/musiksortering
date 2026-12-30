# Identiteten som CI driftsätter med: en pool för GitHubs token, låst till repot, main och
# miljön, och kontot sortering-ci som CI tar identiteten för. Bara ägaren kör den här modulen,
# så att CI aldrig får rätten att ändra IAM (R15 punkt 2–5 och 7). R15 är den i 001-arbetssatt.
#
# Här ligger också registret för jobbets container och rollerna för jobbet, så att registret finns
# före den första driftsättningen (R24 punkt 1 och 2 i 002-sortering). Detsamma gäller det som
# schemat, revisionsloggen och larmet behöver utöver infra/sortering/ (R24 punkt 11 och 13).

locals {
  # Security Token Service byter GitHubs token, Service Account Credentials ger kontots
  # token (R15 punkt 3). IAM och Cloud Resource Manager är redan påslagna (R14). CI får inte slå
  # på API:er, så de för jobbet och registret slås också på här (R24 punkt 1). Mejlkanalen skapas
  # här bara i test, och schemat finns bara i prod (R24 punkt 11).
  api = toset(concat(
    [
      "sts.googleapis.com",
      "iamcredentials.googleapis.com",
      "run.googleapis.com",
      "artifactregistry.googleapis.com",
    ],
    local.i_prod ? ["cloudscheduler.googleapis.com"] : ["monitoring.googleapis.com"],
  ))

  region = "europe-north2"
  i_prod = var.miljo == "prod"

  # Jobbet och dess konto skapas i infra/sortering/ (R14 punkt 1, R24 punkt 3).
  jobbet        = "sortering"
  jobbets_konto = "sortering-jobb@${var.projekt}.iam.gserviceaccount.com"

  # Varje claim i villkoret, med det värde som släpps igenom. Bara likheter förenade med &&,
  # med de numeriska id:na i stället för namnen (R15 punkt 5).
  villkor = {
    repository_owner_id = var.organisationens_id
    repository_id       = var.repots_id
    ref                 = "refs/heads/main"
    environment         = var.miljo
  }

  # Kontots roller på projektet: läsa kontot och API:erna (R15 punkt 7), och skapa, ändra och
  # starta jobbet. Bara röktestet i test läser loggen (R24 punkt 2). Larmpolicyn finns i båda
  # miljöerna och schemat i prod (R24 punkt 11). Kontot får inte läsa mejlkanalen (R24 punkt 13).
  projektroller = toset(concat(
    [
      "roles/iam.serviceAccountViewer",
      "roles/serviceusage.serviceUsageConsumer",
      "roles/run.developer",
      "roles/monitoring.alertPolicyEditor",
    ],
    local.i_prod ? ["roles/cloudscheduler.admin"] : ["roles/logging.viewer"],
  ))
}

resource "google_project_service" "api" {
  for_each = local.api

  project = var.projekt
  service = each.value

  # Andra resurser i projektet kan bero på API:erna (R15 punkt 3, R14 punkt 1).
  disable_on_destroy = false
}

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.projekt
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  description               = "Token från GitHub Actions för driftsättningen (R15)."

  depends_on = [google_project_service.api]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.projekt
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github"
  display_name                       = "GitHub"

  attribute_mapping = merge(
    { "google.subject" = "assertion.sub" },
    { for claim in keys(local.villkor) : "attribute.${claim}" => "assertion.${claim}" },
  )

  attribute_condition = join(" && ", [
    for claim, varde in local.villkor : "assertion.${claim} == '${varde}'"
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "ci" {
  project      = var.projekt
  account_id   = "sortering-ci"
  display_name = "Musiksorteringens driftsättning"
  description  = "CI tar kontots identitet via poolen github. Inga nycklar (R15 punkt 4)."
}

# Den federerade identiteten får bara ta kontots identitet, och bara för repot (R15 punkt 4 och 5).
resource "google_service_account_iam_member" "federerad" {
  service_account_id = google_service_account.ci.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${var.repots_id}"
}

# Tillståndet och låset för infra/sortering/, och bara det (R15 punkt 7). Bucketen har också
# tillståndet för infra/ci/ och, i prod, för infra/fakturering/. Listningen ges på bucketens nivå
# och kan inte begränsas till ett prefix, så CI ser namnen men inte innehållet.
resource "google_storage_bucket_iam_member" "tillstand" {
  bucket = var.state_bucket
  role   = "roles/storage.objectAdmin"
  member = google_service_account.ci.member

  condition {
    title       = "bara-sortering"
    description = "Listning i bucketen, och läsa och skriva bara under sortering/ (R15 punkt 7)."
    expression  = "resource.type == \"storage.googleapis.com/Bucket\" || resource.name.startsWith(\"projects/_/buckets/${var.state_bucket}/objects/sortering/\")"
  }
}

resource "google_project_iam_member" "roll" {
  for_each = local.projektroller

  project = var.projekt
  role    = each.value
  member  = google_service_account.ci.member
}

# Registret för jobbets container (R24 punkt 1 och 7).
resource "google_artifact_registry_repository" "sortering" {
  project       = var.projekt
  location      = local.region
  repository_id = "sortering"
  format        = "DOCKER"
  description   = "Containern för musiksorteringens jobb (R24)."

  # En version som matchar både en policy som behåller och den som raderar behålls.
  # driftsatt.yml sätter taggen aktuell på versionen som driftsätts, så att den aldrig raderas,
  # inte heller efter en återställning till en äldre version. Taggarna matchas på sin början, och
  # innehållets taggar är hextecken, så ingen annan börjar så.
  cleanup_policies {
    id     = "behall-den-aktuella"
    action = "KEEP"

    condition {
      tag_state    = "TAGGED"
      tag_prefixes = ["aktuell"]
    }
  }

  cleanup_policies {
    id     = "behall-de-senaste"
    action = "KEEP"

    most_recent_versions {
      keep_count = 5
    }
  }

  cleanup_policies {
    id     = "radera-ovriga"
    action = "DELETE"

    condition {
      tag_state  = "ANY"
      older_than = "604800s" # 7 dagar
    }
  }

  # Skanningen kostar extra när dess API är påslaget.
  vulnerability_scanning_config {
    enablement_config = "DISABLED"
  }

  depends_on = [google_project_service.api]
}

# Lägga in och läsa containern, men inte radera (R24 punkt 2).
resource "google_artifact_registry_repository_iam_member" "ci" {
  project    = var.projekt
  location   = google_artifact_registry_repository.sortering.location
  repository = google_artifact_registry_repository.sortering.name
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.ci.member
}

# Låta jobbet köra som sortering-jobb, som infra/sortering/ redan har skapat (R14 punkt 1,
# R24 punkt 2).
resource "google_service_account_iam_member" "jobbets_konto" {
  service_account_id = "projects/${var.projekt}/serviceAccounts/${local.jobbets_konto}"
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.ci.member
}

# Jobbet frågar Cloud Run efter andra pågående körningar av sig självt (R15 punkt 4 i 002-sortering).
resource "google_cloud_run_v2_job_iam_member" "jobbets_lasratt" {
  project  = var.projekt
  location = local.region
  name     = local.jobbet
  role     = "roles/run.viewer"
  member   = "serviceAccount:${local.jobbets_konto}"
}

# Testmiljöns mejlkanal för larmet. Prods kanal ligger i infra/fakturering/ (R19 punkt 4, R24 punkt 13).
resource "google_monitoring_notification_channel" "larm" {
  count = local.i_prod ? 0 : 1

  project      = var.projekt
  display_name = "Larm för Musiksortering i test"
  type         = "email"

  labels = {
    email_address = var.larmadress
  }

  depends_on = [google_project_service.api]
}

# Kontot som Cloud Scheduler startar jobbet med. Det får bara starta jobbet och når inte Drive
# (R15 punkt 7 i 002-sortering).
resource "google_service_account" "schema" {
  count = local.i_prod ? 1 : 0

  project      = var.projekt
  account_id   = "sortering-schema"
  display_name = "Musiksorteringens schema"
  description  = "Startar jobbet sortering från Cloud Scheduler. Ingen åtkomst till Drive (R15 i 002-sortering)."
}

resource "google_cloud_run_v2_job_iam_member" "schemats_start" {
  count = local.i_prod ? 1 : 0

  project  = var.projekt
  location = local.region
  name     = local.jobbet
  role     = "roles/run.invoker"
  member   = google_service_account.schema[0].member
}

# Låta CI knyta kontot till schemat (R24 punkt 11).
resource "google_service_account_iam_member" "schemats_konto" {
  count = local.i_prod ? 1 : 0

  service_account_id = google_service_account.schema[0].name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.ci.member
}

# Revisionsloggen sparas i 396 dagar (FR-012, R19 punkt 1). Bucketen och sinken ligger här, så att CI
# inte behöver en roll som också får radera dem (R24 punkt 11). Regionen går inte att ändra efteråt.
resource "google_logging_project_bucket_config" "revision" {
  count = local.i_prod ? 1 : 0

  project        = var.projekt
  location       = local.region
  bucket_id      = "revision"
  retention_days = 396
  description    = "Revisionsloggen för musiksorteringen (R19)."
}

# En sink till en bucket i samma projekt får skriva utan en egen rollbindning (R19, Underlag).
resource "google_logging_project_sink" "revision" {
  count = local.i_prod ? 1 : 0

  project     = var.projekt
  name        = "revision"
  description = "Revisionsposterna till bucketen revision (R19)."
  destination = "logging.googleapis.com/${google_logging_project_bucket_config.revision[0].id}"
  filter      = "jsonPayload.logg=\"revision\""
}
