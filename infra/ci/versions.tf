# Versionerna låses här och i .terraform.lock.hcl (R13 punkt 1).
terraform {
  required_version = ">= 1.13.13"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "8.12.0"
    }
  }

  # Miljöns bucket anges med -backend-config=<miljö>.backend.hcl, som git ignorerar. Varje miljö
  # har sitt tillstånd i sitt eget projekts bucket, med ett eget prefix (R13 punkt 2 och 6,
  # R15 punkt 2).
  backend "gcs" {
    prefix = "ci"
  }
}

# Anropen debiteras miljöns eget projekt när användarens ADC används, inte ADC:s kvotprojekt.
provider "google" {
  project               = var.projekt
  billing_project       = var.projekt
  user_project_override = true
}
