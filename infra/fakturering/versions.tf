# Versionerna låses här och i .terraform.lock.hcl (R13 punkt 1).
terraform {
  required_version = ">= 1.13.13"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # Bucketen anges med -backend-config=fakturering.backend.hcl, som git ignorerar (R13 punkt 6).
  # Tillståndet ligger i prod-projektets bucket (R13 punkt 2 och 4).
  backend "gcs" {
    prefix = "fakturering"
  }
}

# Budget-API:t kräver ett projekt att debitera anropen mot när användarens ADC används
# (R13 punkt 3.5).
provider "google" {
  billing_project       = var.kanalprojekt
  user_project_override = true
}
