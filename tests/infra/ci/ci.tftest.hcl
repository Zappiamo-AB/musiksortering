# Identiteten för CI-driftsättningen och registret i rotmodulen infra/ci/ (T146, R15 punkt 2–5, 7
# och 10 i 001-arbetssatt, och T061, R24 punkt 1, 2 och 7 i 002-sortering), och det som schemat,
# revisionsloggen och larmet behöver (T080 och T081, R24 punkt 11 och 13 och R19 punkt 1 och 4 i
# 002-sortering). R15 nedan är den i 001-arbetssatt, om inget annat sägs.
#
# Körs från repots rot med
#   tofu -chdir=infra/ci test -test-directory=../../tests/infra/ci
# Providern är mockad, så inget anrop går till GCP. Värdena nedan är påhittade.
#
# OpenTofu kan inte utvärdera Googles CEL. Villkoret prövas därför så här: det ska bestå av
# likheter mellan ett claim och ett värde (`assertion.<claim> == '<värde>'`, eller
# `attribute.<namn>` som mappningen pekar på ett claim), förenade med `&&`. Proven läser ut
# likheterna med regexall och prövar dem mot påhittade token, där en del i taget är fel
# (R15 punkt 10). Att inget annat står i villkoret prövas för sig, så att utvärderingen
# täcker hela villkoret.
#
# Villkoret på state-bucketen (R15 punkt 7) prövas på samma sätt: det ska bestå av
# `resource.type == "<typ>"` och `resource.name.startsWith("<början>")` förenade med `||`, och
# delarna prövas mot påhittade resursnamn i Cloud Storage.
#
# Att modulen bara har rollerna i R15 punkt 7 och R24 punkt 2 och 11 prövas i
# tests/unit/test_infra_ci.py, eftersom ett prov här bara ser de resurser det nämner.

mock_provider "google" {
  mock_resource "google_service_account" {
    defaults = {
      email  = "sortering-ci@exempel-test.iam.gserviceaccount.com"
      member = "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
      name   = "projects/exempel-test/serviceAccounts/sortering-ci@exempel-test.iam.gserviceaccount.com"
      id     = "projects/exempel-test/serviceAccounts/sortering-ci@exempel-test.iam.gserviceaccount.com"
    }
  }

  mock_resource "google_iam_workload_identity_pool" {
    defaults = {
      name = "projects/123456789012/locations/global/workloadIdentityPools/github"
    }
  }

  mock_resource "google_artifact_registry_repository" {
    defaults = {
      name = "sortering"
      id   = "projects/exempel-test/locations/europe-north2/repositories/sortering"
    }
  }

  # Mejlkanalen finns bara i test och revisionsbucketen bara i prod.
  mock_resource "google_monitoring_notification_channel" {
    defaults = {
      name = "projects/exempel-test/notificationChannels/1234567890"
      id   = "projects/exempel-test/notificationChannels/1234567890"
    }
  }

  mock_resource "google_logging_project_bucket_config" {
    defaults = {
      name = "projects/exempel-prod/locations/europe-north2/buckets/revision"
      id   = "projects/exempel-prod/locations/europe-north2/buckets/revision"
    }
  }
}

# Schemats konto finns bara i prod.
override_resource {
  target = google_service_account.schema
  values = {
    email  = "sortering-schema@exempel-prod.iam.gserviceaccount.com"
    member = "serviceAccount:sortering-schema@exempel-prod.iam.gserviceaccount.com"
    name   = "projects/exempel-prod/serviceAccounts/sortering-schema@exempel-prod.iam.gserviceaccount.com"
    id     = "projects/exempel-prod/serviceAccounts/sortering-schema@exempel-prod.iam.gserviceaccount.com"
  }
}

variables {
  projekt            = "exempel-test"
  miljo              = "test"
  organisationens_id = "111111"
  repots_id          = "222222"
  state_bucket       = "exempel-test-tfstate"
  larmadress         = "larm@example.com"

  # En likhet i villkoret: typen (assertion eller attribute), namnet och värdet.
  klausul = "(assertion|attribute)\\.([a-z_]+)\\s*==\\s*[\"']([^\"']*)[\"']"

  # Token från GitHub, där varje fel token har en del fel (R15 punkt 5 och 10).
  token_mot_test = {
    ratt = {
      sub                 = "repo:exempel/exempel:environment:test"
      repository_owner_id = "111111"
      repository_id       = "222222"
      ref                 = "refs/heads/main"
      environment         = "test"
    }
    fel_organisation = {
      sub                 = "repo:exempel/exempel:environment:test"
      repository_owner_id = "999999"
      repository_id       = "222222"
      ref                 = "refs/heads/main"
      environment         = "test"
    }
    fel_repo = {
      sub                 = "repo:exempel/exempel:environment:test"
      repository_owner_id = "111111"
      repository_id       = "999999"
      ref                 = "refs/heads/main"
      environment         = "test"
    }
    annan_gren = {
      sub                 = "repo:exempel/exempel:environment:test"
      repository_owner_id = "111111"
      repository_id       = "222222"
      ref                 = "refs/heads/annan"
      environment         = "test"
    }
    fel_miljo = {
      sub                 = "repo:exempel/exempel:environment:prod"
      repository_owner_id = "111111"
      repository_id       = "222222"
      ref                 = "refs/heads/main"
      environment         = "prod"
    }
  }

  # En del av villkoret på state-bucketen: resursens typ eller namnets början, och värdet.
  bucketdel = "resource\\.(type|name)(?:\\s*==\\s*|\\.startsWith\\()\\s*\"([^\"]*)\"\\s*\\)?"

  # Påhittade resurser i Cloud Storage som villkoret på state-bucketen prövas mot (R15 punkt 7).
  resurser_i_test_bucketen = {
    bucketen = {
      type = "storage.googleapis.com/Bucket"
      name = "projects/_/buckets/exempel-test-tfstate"
    }
    objekt_under_sortering = {
      type = "storage.googleapis.com/Object"
      name = "projects/_/buckets/exempel-test-tfstate/objects/sortering/default.tfstate"
    }
    objekt_under_ci = {
      type = "storage.googleapis.com/Object"
      name = "projects/_/buckets/exempel-test-tfstate/objects/ci/default.tfstate"
    }
    objekt_under_fakturering = {
      type = "storage.googleapis.com/Object"
      name = "projects/_/buckets/exempel-test-tfstate/objects/fakturering/default.tfstate"
    }
    objekt_i_annan_bucket = {
      type = "storage.googleapis.com/Object"
      name = "projects/_/buckets/exempel-annan/objects/sortering/default.tfstate"
    }
  }

  token_mot_prod = {
    ratt = {
      sub                 = "repo:exempel/exempel:environment:prod"
      repository_owner_id = "111111"
      repository_id       = "222222"
      ref                 = "refs/heads/main"
      environment         = "prod"
    }
    fel_miljo = {
      sub                 = "repo:exempel/exempel:environment:test"
      repository_owner_id = "111111"
      repository_id       = "222222"
      ref                 = "refs/heads/main"
      environment         = "test"
    }
  }
}

run "api_erna_i_test_ar_paslagna_med_monitoring_och_stangs_inte_av" {
  assert {
    condition = toset(keys(google_project_service.api)) == toset([
      "sts.googleapis.com",
      "iamcredentials.googleapis.com",
      "run.googleapis.com",
      "artifactregistry.googleapis.com",
      "monitoring.googleapis.com",
    ])
    error_message = "Modulen ska i test slå på sts, iamcredentials, run, artifactregistry och monitoring, och bara dem (R15 punkt 3, R24 punkt 1 och 11)."
  }

  assert {
    condition = alltrue([
      for namn, tjanst in google_project_service.api : tjanst.service == namn && tjanst.project == "exempel-test"
    ])
    error_message = "Varje API ska slås på med sitt eget namn i miljöns projekt (R15 punkt 3)."
  }

  assert {
    condition = alltrue([
      for tjanst in google_project_service.api : tjanst.disable_on_destroy == false
    ])
    error_message = "Inget API ska stängas av vid tofu destroy (R15 punkt 3, R14 punkt 1, R24 punkt 1)."
  }
}

run "api_erna_i_prod_ar_paslagna_med_cloudscheduler_och_stangs_inte_av" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition = toset(keys(google_project_service.api)) == toset([
      "sts.googleapis.com",
      "iamcredentials.googleapis.com",
      "run.googleapis.com",
      "artifactregistry.googleapis.com",
      "cloudscheduler.googleapis.com",
    ])
    error_message = "Modulen ska i prod slå på sts, iamcredentials, run, artifactregistry och cloudscheduler, och bara dem (R15 punkt 3, R24 punkt 1 och 11)."
  }

  assert {
    condition = alltrue([
      for namn, tjanst in google_project_service.api :
      tjanst.service == namn && tjanst.project == "exempel-prod" && tjanst.disable_on_destroy == false
    ])
    error_message = "Varje API ska slås på med sitt eget namn i prod-projektet och inte stängas av vid tofu destroy (R15 punkt 3, R24 punkt 1)."
  }
}

run "poolen_och_providern_heter_github_med_githubs_utfardare" {
  assert {
    condition     = google_iam_workload_identity_pool.github.workload_identity_pool_id == "github"
    error_message = "Poolen ska heta github (R15 punkt 3)."
  }

  assert {
    condition     = google_iam_workload_identity_pool.github.project == "exempel-test"
    error_message = "Poolen ska ligga i miljöns projekt, en pool per projekt (R15 punkt 3)."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.workload_identity_pool_provider_id == "github"
    error_message = "Providern ska heta github (R15 punkt 3)."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.workload_identity_pool_id == "github"
    error_message = "Providern ska ligga i poolen github (R15 punkt 3)."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.project == "exempel-test"
    error_message = "Providern ska ligga i miljöns projekt (R15 punkt 3)."
  }

  assert {
    condition     = google_iam_workload_identity_pool_provider.github.oidc[0].issuer_uri == "https://token.actions.githubusercontent.com"
    error_message = "Providern ska lita på GitHubs utfärdare (R15 punkt 3)."
  }
}

run "mappningen_har_subject_och_attributen_for_claims_i_villkoret" {
  assert {
    condition = google_iam_workload_identity_pool_provider.github.attribute_mapping == tomap({
      "google.subject"                = "assertion.sub"
      "attribute.repository_owner_id" = "assertion.repository_owner_id"
      "attribute.repository_id"       = "assertion.repository_id"
      "attribute.ref"                 = "assertion.ref"
      "attribute.environment"         = "assertion.environment"
    })
    error_message = "Mappningen ska vara google.subject = assertion.sub och ett attribut för varje claim i villkoret (R15 punkt 5)."
  }
}

run "villkoret_bestar_bara_av_likheter_forenade_med_och" {
  assert {
    condition = replace(
      replace(google_iam_workload_identity_pool_provider.github.attribute_condition, "/${var.klausul}/", ""),
      "/[\\s()&]/", ""
    ) == ""
    error_message = "Villkoret ska bara bestå av likheter mellan claims och värden förenade med &&, så att proven täcker hela villkoret (R15 punkt 5 och 10)."
  }
}

run "villkoret_slapper_bara_igenom_ratt_organisation_repo_gren_och_miljo_i_test" {
  assert {
    condition = {
      for fall, token in var.token_mot_test : fall => length(regexall(var.klausul, google_iam_workload_identity_pool_provider.github.attribute_condition)) > 0 && alltrue([
        for likhet in regexall(var.klausul, google_iam_workload_identity_pool_provider.github.attribute_condition) :
        lookup(token, likhet[0] == "assertion" ? likhet[1] : trimprefix(lookup(google_iam_workload_identity_pool_provider.github.attribute_mapping, "attribute.${likhet[1]}", ""), "assertion."), null) == likhet[2]
      ])
      } == {
      ratt             = true
      fel_organisation = false
      fel_repo         = false
      annan_gren       = false
      fel_miljo        = false
    }
    error_message = "Villkoret i test ska släppa igenom rätt token, och fel organisation, fel repo, en annan gren än main och fel miljö ska var för sig ge falskt (R15 punkt 5 och 10)."
  }
}

run "villkoret_slapper_bara_igenom_miljon_prod_i_prod" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition = {
      for fall, token in var.token_mot_prod : fall => length(regexall(var.klausul, google_iam_workload_identity_pool_provider.github.attribute_condition)) > 0 && alltrue([
        for likhet in regexall(var.klausul, google_iam_workload_identity_pool_provider.github.attribute_condition) :
        lookup(token, likhet[0] == "assertion" ? likhet[1] : trimprefix(lookup(google_iam_workload_identity_pool_provider.github.attribute_mapping, "attribute.${likhet[1]}", ""), "assertion."), null) == likhet[2]
      ])
      } == {
      ratt      = true
      fel_miljo = false
    }
    error_message = "Villkoret i prod ska släppa igenom miljön prod, och en token för miljön test ska ge falskt mot prod-poolen (R15 punkt 5 och 10)."
  }
}

run "kontot_sortering_ci_i_miljons_projekt" {
  assert {
    condition     = google_service_account.ci.account_id == "sortering-ci"
    error_message = "Kontot för driftsättningen ska heta sortering-ci (R15 punkt 4)."
  }

  assert {
    condition     = google_service_account.ci.project == "exempel-test"
    error_message = "Kontot ska ligga i miljöns projekt (R15 punkt 4)."
  }
}

run "repots_principalset_far_workloadidentityuser_pa_kontot" {
  assert {
    condition     = google_service_account_iam_member.federerad.role == "roles/iam.workloadIdentityUser"
    error_message = "Den federerade identiteten ska bara få roles/iam.workloadIdentityUser på kontot (R15 punkt 4)."
  }

  assert {
    condition     = google_service_account_iam_member.federerad.service_account_id == "projects/exempel-test/serviceAccounts/sortering-ci@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen ska ges på kontot sortering-ci (R15 punkt 4)."
  }

  assert {
    condition     = google_service_account_iam_member.federerad.member == "principalSet://iam.googleapis.com/projects/123456789012/locations/global/workloadIdentityPools/github/attribute.repository_id/222222"
    error_message = "Rollen ska ges till principalSet med attribute.repository_id och repots id (R15 punkt 5)."
  }
}

run "kontot_far_objectadmin_pa_miljons_state_bucket" {
  assert {
    condition     = google_storage_bucket_iam_member.tillstand.bucket == "exempel-test-tfstate"
    error_message = "Rollen för tillståndet ska ges på miljöns state-bucket (R15 punkt 7)."
  }

  assert {
    condition     = google_storage_bucket_iam_member.tillstand.role == "roles/storage.objectAdmin"
    error_message = "Kontot ska ha roles/storage.objectAdmin på state-bucketen (R15 punkt 7)."
  }

  assert {
    condition     = google_storage_bucket_iam_member.tillstand.member == "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen på state-bucketen ska ges till kontot sortering-ci (R15 punkt 7)."
  }
}

run "kontot_far_rollerna_pa_projektet_i_test" {
  assert {
    condition = toset([
      for bindning in google_project_iam_member.roll : bindning.role
      ]) == toset([
      "roles/iam.serviceAccountViewer",
      "roles/serviceusage.serviceUsageConsumer",
      "roles/run.developer",
      "roles/logging.viewer",
      "roles/monitoring.alertPolicyEditor",
    ])
    error_message = "Kontot ska i test ha serviceAccountViewer, serviceUsageConsumer, run.developer, logging.viewer och monitoring.alertPolicyEditor på projektet, och bara dem (R15 punkt 7, R24 punkt 2 och 11)."
  }

  assert {
    condition = alltrue([
      for bindning in google_project_iam_member.roll :
      bindning.project == "exempel-test" && bindning.member == "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
    ])
    error_message = "Rollerna på projektet ska ges till kontot sortering-ci i miljöns projekt (R15 punkt 7, R24 punkt 2)."
  }
}

# Kontots adress är mockad och därför densamma i båda miljöerna.
run "kontot_far_rollerna_pa_projektet_i_prod" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition = toset([
      for bindning in google_project_iam_member.roll : bindning.role
      ]) == toset([
      "roles/iam.serviceAccountViewer",
      "roles/serviceusage.serviceUsageConsumer",
      "roles/run.developer",
      "roles/monitoring.alertPolicyEditor",
      "roles/cloudscheduler.admin",
    ])
    error_message = "Kontot ska i prod ha serviceAccountViewer, serviceUsageConsumer, run.developer, monitoring.alertPolicyEditor och cloudscheduler.admin på projektet, och bara dem, alltså inte logging.viewer eller logging.configWriter (R15 punkt 7, R24 punkt 2 och 11)."
  }

  assert {
    condition = alltrue([
      for bindning in google_project_iam_member.roll :
      bindning.project == "exempel-prod" && bindning.member == "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
    ])
    error_message = "Rollerna på projektet ska ges till kontot sortering-ci i miljöns projekt (R15 punkt 7, R24 punkt 2)."
  }
}

run "rollen_pa_state_bucketen_har_villkoret_for_sortering_i_test" {
  assert {
    condition     = try(one(google_storage_bucket_iam_member.tillstand.condition).title, "") != ""
    error_message = "Rollen på state-bucketen ska ha ett villkor med en titel (R15 punkt 7)."
  }

  assert {
    condition     = try(one(google_storage_bucket_iam_member.tillstand.condition).expression, "") == "resource.type == \"storage.googleapis.com/Bucket\" || resource.name.startsWith(\"projects/_/buckets/exempel-test-tfstate/objects/sortering/\")"
    error_message = "Villkoret på state-bucketen ska vara uttrycket i R15 punkt 7 med miljöns state-bucket."
  }
}

run "rollen_pa_state_bucketen_har_villkoret_for_sortering_i_prod" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition     = try(one(google_storage_bucket_iam_member.tillstand.condition).expression, "") == "resource.type == \"storage.googleapis.com/Bucket\" || resource.name.startsWith(\"projects/_/buckets/exempel-prod-tfstate/objects/sortering/\")"
    error_message = "Villkoret på state-bucketen i prod ska vara uttrycket i R15 punkt 7 med prods state-bucket."
  }
}

run "villkoret_pa_state_bucketen_bestar_bara_av_typen_och_namnets_borjan_forenade_med_eller" {
  assert {
    condition = replace(
      replace(try(one(google_storage_bucket_iam_member.tillstand.condition).expression, "saknas"), "/${var.bucketdel}/", ""),
      "/[\\s|]/", ""
    ) == ""
    error_message = "Villkoret på state-bucketen ska bara bestå av resource.type == och resource.name.startsWith förenade med ||, så att provet täcker hela villkoret (R15 punkt 7)."
  }
}

run "villkoret_pa_state_bucketen_slapper_bara_igenom_bucketen_och_objekt_under_sortering" {
  assert {
    condition = {
      for fall, resurs in var.resurser_i_test_bucketen : fall => anytrue([
        for del in regexall(var.bucketdel, try(one(google_storage_bucket_iam_member.tillstand.condition).expression, "")) :
        del[0] == "type" ? resurs.type == del[1] : startswith(resurs.name, del[1])
      ])
      } == {
      bucketen                 = true
      objekt_under_sortering   = true
      objekt_under_ci          = false
      objekt_under_fakturering = false
      objekt_i_annan_bucket    = false
    }
    error_message = "Villkoret på state-bucketen ska släppa igenom bucketen och objekt under sortering/, men inte objekt under ci/ eller fakturering/ eller objekt i en annan bucket (R15 punkt 7)."
  }
}

run "registret_sortering_for_docker_i_europe_north2" {
  assert {
    condition     = google_artifact_registry_repository.sortering.repository_id == "sortering"
    error_message = "Registret ska heta sortering (R24 punkt 1)."
  }

  assert {
    condition     = google_artifact_registry_repository.sortering.format == "DOCKER"
    error_message = "Registret ska ha formatet Docker (R24 punkt 1)."
  }

  assert {
    condition     = google_artifact_registry_repository.sortering.location == "europe-north2"
    error_message = "Registret ska ligga i europe-north2 (R24 punkt 1)."
  }

  assert {
    condition     = google_artifact_registry_repository.sortering.project == "exempel-test"
    error_message = "Registret ska ligga i miljöns projekt, ett per projekt (R24 punkt 1)."
  }
}

# Reglerna räknas per åtgärd, så att en regel för mycket också underkänns. Ett fält som inte är
# satt är null eller tomt, och tag_state är då ANY.
run "registret_har_tva_regler_som_behaller_och_en_som_raderar" {
  assert {
    condition = {
      for atgard in ["KEEP", "DELETE"] : atgard => length([
        for policy in google_artifact_registry_repository.sortering.cleanup_policies : policy if policy.action == atgard
      ])
      } == {
      KEEP   = 2
      DELETE = 1
    }
    error_message = "Registret ska ha två regler som behåller (de 5 senaste och taggen aktuell) och en som raderar (R24 punkt 7)."
  }

  assert {
    condition     = length(google_artifact_registry_repository.sortering.cleanup_policies) == 3
    error_message = "Registret ska inte ha några andra regler (R24 punkt 7)."
  }
}

run "registret_behaller_de_5_senaste_och_raderar_ovriga_efter_7_dagar" {
  assert {
    condition = jsonencode([
      for policy in google_artifact_registry_repository.sortering.cleanup_policies : [
        policy.most_recent_versions[*].keep_count,
        length(policy.condition),
        length(flatten([for senaste in policy.most_recent_versions : coalesce(senaste.package_name_prefixes, [])])),
      ] if policy.action == "KEEP" && length(policy.most_recent_versions) > 0
    ]) == "[[[5],0,0]]"
    error_message = "Registret ska ha en regel som behåller de 5 senaste versionerna, utan andra villkor (R24 punkt 7)."
  }

  assert {
    condition = jsonencode([
      for policy in google_artifact_registry_repository.sortering.cleanup_policies :
      [for villkor in policy.condition : contains(["7d", "604800s"], villkor.older_than)] if policy.action == "DELETE"
    ]) == "[[true]]"
    error_message = "Registret ska ha en regel som raderar versioner äldre än 7 dagar (R24 punkt 7)."
  }

  assert {
    condition = alltrue(flatten([
      for policy in google_artifact_registry_repository.sortering.cleanup_policies : [
        for villkor in policy.condition :
        coalesce(villkor.tag_state, "ANY") == "ANY" && villkor.newer_than == null && length(concat(
          coalesce(villkor.tag_prefixes, []),
          coalesce(villkor.version_name_prefixes, []),
          coalesce(villkor.package_name_prefixes, []),
        )) == 0
      ] if policy.action == "DELETE"
    ]))
    error_message = "Raderingen ska gälla alla övriga versioner, med och utan tagg (R24 punkt 7)."
  }

  assert {
    condition     = google_artifact_registry_repository.sortering.cleanup_policy_dry_run != true
    error_message = "Gallringen ska radera på riktigt, inte bara provköras (R24 punkt 7)."
  }
}

# Annars kan en återställning peka jobbet på en container som sedan raderas (R24 punkt 7).
run "registret_behaller_alltid_versionen_med_taggen_aktuell" {
  assert {
    condition = jsonencode([
      for policy in google_artifact_registry_repository.sortering.cleanup_policies :
      [for villkor in policy.condition : villkor.tag_prefixes] if policy.action == "KEEP" && length(policy.condition) > 0
    ]) == "[[[\"aktuell\"]]]"
    error_message = "Registret ska ha en regel som behåller versioner med taggen aktuell, och bara den taggen (R24 punkt 7)."
  }

  assert {
    condition = alltrue(flatten([
      for policy in google_artifact_registry_repository.sortering.cleanup_policies : [
        for villkor in policy.condition :
        villkor.tag_state == "TAGGED" && length(concat(
          coalesce(villkor.version_name_prefixes, []),
          coalesce(villkor.package_name_prefixes, []),
        )) == 0
      ] if policy.action == "KEEP"
    ]))
    error_message = "Regeln för aktuell ska gälla versioner med tagg, utan andra begränsningar (R24 punkt 7)."
  }

  assert {
    condition = alltrue(flatten([
      for policy in google_artifact_registry_repository.sortering.cleanup_policies : [
        for villkor in policy.condition : villkor.older_than == null && villkor.newer_than == null
      ] if policy.action == "KEEP"
    ]))
    error_message = "Regeln för aktuell ska inte ha någon tidsgräns (R24 punkt 7)."
  }
}

run "registret_skannas_inte" {
  assert {
    condition     = try(one(google_artifact_registry_repository.sortering.vulnerability_scanning_config).enablement_config, "") == "DISABLED"
    error_message = "Sårbarhetsskanningen ska uttryckligen vara avstängd på registret (R24 punkt 7)."
  }
}

run "kontot_far_artifactregistry_writer_pa_bara_registret" {
  assert {
    condition     = google_artifact_registry_repository_iam_member.ci.role == "roles/artifactregistry.writer"
    error_message = "Kontot ska ha roles/artifactregistry.writer på registret (R24 punkt 2)."
  }

  assert {
    condition     = basename(google_artifact_registry_repository_iam_member.ci.repository) == "sortering"
    error_message = "Rollen ska ges på registret sortering (R24 punkt 2)."
  }

  assert {
    condition     = google_artifact_registry_repository_iam_member.ci.location == "europe-north2" && google_artifact_registry_repository_iam_member.ci.project == "exempel-test"
    error_message = "Rollen ska ges på registret i europe-north2 i miljöns projekt (R24 punkt 1 och 2)."
  }

  assert {
    condition     = google_artifact_registry_repository_iam_member.ci.member == "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen på registret ska ges till kontot sortering-ci (R24 punkt 2)."
  }
}

run "kontot_far_serviceaccountuser_pa_jobbets_konto" {
  assert {
    condition     = google_service_account_iam_member.jobbets_konto.role == "roles/iam.serviceAccountUser"
    error_message = "Kontot ska ha roles/iam.serviceAccountUser på jobbets konto (R24 punkt 2)."
  }

  assert {
    condition     = google_service_account_iam_member.jobbets_konto.service_account_id == "projects/exempel-test/serviceAccounts/sortering-jobb@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen ska ges på bara kontot sortering-jobb i miljöns projekt (R24 punkt 2)."
  }

  assert {
    condition     = google_service_account_iam_member.jobbets_konto.member == "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen på jobbets konto ska ges till kontot sortering-ci (R24 punkt 2)."
  }
}

run "jobbets_konto_far_run_viewer_pa_bara_jobbet_i_test" {
  assert {
    condition     = google_cloud_run_v2_job_iam_member.jobbets_lasratt.role == "roles/run.viewer"
    error_message = "Jobbets konto ska ha roles/run.viewer på jobbet (contracts/jobbet.md, Behörigheter, R24 punkt 11)."
  }

  assert {
    condition     = google_cloud_run_v2_job_iam_member.jobbets_lasratt.name == "sortering" && google_cloud_run_v2_job_iam_member.jobbets_lasratt.location == "europe-north2" && google_cloud_run_v2_job_iam_member.jobbets_lasratt.project == "exempel-test"
    error_message = "Rollen ska ges på bara jobbet sortering i test-projektet (contracts/jobbet.md, Behörigheter)."
  }

  assert {
    condition     = google_cloud_run_v2_job_iam_member.jobbets_lasratt.member == "serviceAccount:sortering-jobb@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen ska ges till kontot sortering-jobb (contracts/jobbet.md, Behörigheter)."
  }
}

run "jobbets_konto_far_run_viewer_pa_bara_jobbet_i_prod" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition     = google_cloud_run_v2_job_iam_member.jobbets_lasratt.role == "roles/run.viewer"
    error_message = "Jobbets konto ska ha roles/run.viewer på jobbet (contracts/jobbet.md, Behörigheter, R24 punkt 11)."
  }

  assert {
    condition     = google_cloud_run_v2_job_iam_member.jobbets_lasratt.name == "sortering" && google_cloud_run_v2_job_iam_member.jobbets_lasratt.location == "europe-north2" && google_cloud_run_v2_job_iam_member.jobbets_lasratt.project == "exempel-prod"
    error_message = "Rollen ska ges på bara jobbet sortering i prod-projektet (contracts/jobbet.md, Behörigheter)."
  }

  assert {
    condition     = google_cloud_run_v2_job_iam_member.jobbets_lasratt.member == "serviceAccount:sortering-jobb@exempel-prod.iam.gserviceaccount.com"
    error_message = "Rollen ska ges till kontot sortering-jobb (contracts/jobbet.md, Behörigheter)."
  }
}

run "mejlkanalen_i_test_gar_till_larmadressen_och_dess_namn_ar_utdata" {
  assert {
    condition     = length(google_monitoring_notification_channel.larm) == 1
    error_message = "Test ska ha en egen mejlkanal (R19 punkt 4, R24 punkt 11 och 13)."
  }

  assert {
    condition     = one(google_monitoring_notification_channel.larm).type == "email" && one(google_monitoring_notification_channel.larm).enabled != false
    error_message = "Kanalen ska vara en påslagen mejlkanal (R19 punkt 4, R24 punkt 13)."
  }

  assert {
    condition     = one(google_monitoring_notification_channel.larm).labels["email_address"] == "larm@example.com"
    error_message = "Kanalen ska skicka till adressen i variabeln larmadress (R24 punkt 13)."
  }

  assert {
    condition     = one(google_monitoring_notification_channel.larm).project == "exempel-test"
    error_message = "Kanalen ska ligga i test-projektet (R24 punkt 13)."
  }

  assert {
    condition     = output.larmkanal == "projects/exempel-test/notificationChannels/1234567890"
    error_message = "Utdata larmkanal ska vara kanalens fullständiga namn (R24 punkt 13)."
  }
}

run "prod_godtar_en_tom_larmadress_och_har_ingen_mejlkanal_i_modulen" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
    larmadress   = ""
  }

  assert {
    condition     = length(google_monitoring_notification_channel.larm) == 0
    error_message = "Prods mejlkanal ligger i infra/fakturering/, inte här (R24 punkt 13)."
  }

  assert {
    condition     = output.larmkanal == null
    error_message = "Utdata larmkanal ska vara null i prod (R24 punkt 13)."
  }
}

run "en_tom_larmadress_underkanns_i_test" {
  command = plan

  variables {
    larmadress = ""
  }

  expect_failures = [var.larmadress]
}

run "test_har_varken_schemats_konto_revisionsbucket_eller_sink" {
  assert {
    condition     = length(google_service_account.schema) == 0
    error_message = "Kontot sortering-schema ska bara finnas i prod (R15 punkt 7 i 002-sortering, R24 punkt 11)."
  }

  assert {
    condition     = length(google_cloud_run_v2_job_iam_member.schemats_start) == 0 && length(google_service_account_iam_member.schemats_konto) == 0
    error_message = "Rollerna för schemats konto ska bara finnas i prod (R24 punkt 11 och 13)."
  }

  assert {
    condition     = length(google_logging_project_bucket_config.revision) == 0
    error_message = "Revisionsbucketen ska bara finnas i prod (R24 punkt 11 och 13)."
  }

  assert {
    condition     = length(google_logging_project_sink.revision) == 0
    error_message = "Sinken ska bara finnas i prod (R19 punkt 1, R24 punkt 11 och 13)."
  }
}

run "schemats_konto_i_prod_far_starta_bara_jobbet" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition     = one(google_service_account.schema).account_id == "sortering-schema" && one(google_service_account.schema).project == "exempel-prod"
    error_message = "Prod ska ha kontot sortering-schema (R15 punkt 7 i 002-sortering, R24 punkt 13)."
  }

  assert {
    condition     = one(google_cloud_run_v2_job_iam_member.schemats_start).role == "roles/run.invoker"
    error_message = "Schemats konto ska ha roles/run.invoker (R15 punkt 7 i 002-sortering)."
  }

  assert {
    condition     = one(google_cloud_run_v2_job_iam_member.schemats_start).name == "sortering" && one(google_cloud_run_v2_job_iam_member.schemats_start).location == "europe-north2" && one(google_cloud_run_v2_job_iam_member.schemats_start).project == "exempel-prod"
    error_message = "Rollen ska ges på bara jobbet sortering i prod-projektet (R15 punkt 7 i 002-sortering)."
  }

  assert {
    condition     = one(google_cloud_run_v2_job_iam_member.schemats_start).member == "serviceAccount:sortering-schema@exempel-prod.iam.gserviceaccount.com"
    error_message = "Rollen ska ges till kontot sortering-schema (R15 punkt 7 i 002-sortering, R24 punkt 13)."
  }
}

# Den som knyter kontot till schemat behöver iam.serviceAccounts.actAs (R24, Underlag). Adressen
# till sortering-ci är mockad och därför densamma i båda miljöerna.
run "kontot_far_serviceaccountuser_pa_schemats_konto_i_prod" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition     = one(google_service_account_iam_member.schemats_konto).role == "roles/iam.serviceAccountUser"
    error_message = "Kontot ska ha roles/iam.serviceAccountUser på schemats konto (R24 punkt 11 och 13)."
  }

  assert {
    condition     = one(google_service_account_iam_member.schemats_konto).service_account_id == "projects/exempel-prod/serviceAccounts/sortering-schema@exempel-prod.iam.gserviceaccount.com"
    error_message = "Rollen ska ges på bara kontot sortering-schema (R24 punkt 11 och 13)."
  }

  assert {
    condition     = one(google_service_account_iam_member.schemats_konto).member == "serviceAccount:sortering-ci@exempel-test.iam.gserviceaccount.com"
    error_message = "Rollen på schemats konto ska ges till kontot sortering-ci (R24 punkt 11 och 13)."
  }
}

run "revisionsbucketen_i_prod_sparar_i_396_dagar_i_europe_north2" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition     = one(google_logging_project_bucket_config.revision).bucket_id == "revision" && one(google_logging_project_bucket_config.revision).project == "exempel-prod"
    error_message = "Prod ska ha revisionsbucketen revision (R19 punkt 1, R24 punkt 13)."
  }

  assert {
    condition     = one(google_logging_project_bucket_config.revision).location == "europe-north2"
    error_message = "Revisionsbucketen ska ligga i europe-north2 (FR-012, R19 punkt 1)."
  }

  assert {
    condition     = one(google_logging_project_bucket_config.revision).retention_days == 396
    error_message = "Revisionsbucketen ska spara posterna i 396 dagar (FR-012, R19 punkt 1)."
  }

  assert {
    condition     = one(google_logging_project_bucket_config.revision).locked != true
    error_message = "Revisionsbucketen ska inte vara låst (R24 punkt 13)."
  }
}

run "sinken_i_prod_skickar_alla_revisionsposter_till_bucketen" {
  variables {
    projekt      = "exempel-prod"
    miljo        = "prod"
    state_bucket = "exempel-prod-tfstate"
  }

  assert {
    condition     = one(google_logging_project_sink.revision).name == "revision" && one(google_logging_project_sink.revision).project == "exempel-prod"
    error_message = "Prod ska ha sinken revision (R19 punkt 1, R24 punkt 13)."
  }

  assert {
    condition     = one(google_logging_project_sink.revision).destination == "logging.googleapis.com/projects/exempel-prod/locations/europe-north2/buckets/revision"
    error_message = "Sinken ska skicka till revisionsbucketen (R19 punkt 1, R24 punkt 13)."
  }

  assert {
    condition     = one(google_logging_project_sink.revision).filter == "jsonPayload.logg=\"revision\""
    error_message = "Sinken ska ha filtret jsonPayload.logg=\"revision\" (R19 punkt 1, R24 punkt 13)."
  }

  assert {
    condition     = one(google_logging_project_sink.revision).disabled != true && length(one(google_logging_project_sink.revision).exclusions) == 0
    error_message = "Sinken ska vara påslagen och inte undanta några poster (FR-012, R19 punkt 1)."
  }
}
