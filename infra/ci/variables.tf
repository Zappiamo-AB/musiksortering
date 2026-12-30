# Värdena står i <miljö>.tfvars, som git ignorerar (R13 punkt 6, R7 punkt 3).
# Se exempel.tfvars.example.

variable "projekt" {
  description = "Id för miljöns GCP-projekt, test eller prod."
  type        = string
}

variable "miljo" {
  description = "GitHub-miljön som får logga in i projektet: test eller prod (R15 punkt 5 och 6)."
  type        = string

  validation {
    condition     = contains(["test", "prod"], var.miljo)
    error_message = "miljo ska vara test eller prod."
  }
}

variable "organisationens_id" {
  description = "GitHub-organisationens numeriska id, claimet repository_owner_id (R15 punkt 5)."
  type        = string
}

variable "repots_id" {
  description = "Repots numeriska id på GitHub, claimet repository_id (R15 punkt 5)."
  type        = string
}

variable "state_bucket" {
  description = "Miljöns state-bucket för OpenTofu (R13 punkt 2, R15 punkt 7)."
  type        = string
}

variable "larmadress" {
  description = "Gruppadressen som får larmet från testmiljön. Används inte i prod (R24 punkt 13)."
  type        = string
  default     = ""
  sensitive   = true

  validation {
    condition     = var.miljo != "test" || var.larmadress != ""
    error_message = "larmadress är tom. I test ska den vara driftgruppens adress."
  }
}
