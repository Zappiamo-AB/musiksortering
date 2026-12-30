# I CI kommer värdena från miljöhemligheter, och lokalt från <miljö>.tfvars, som git ignorerar
# (R13 punkt 6). GitHub ger en tom sträng för en hemlighet som saknas, så ett tomt värde underkänns
# (R24 punkt 4). Se exempel.tfvars.example.

variable "projekt" {
  description = "Id för miljöns GCP-projekt, test eller prod."
  type        = string

  validation {
    condition     = var.projekt != ""
    error_message = "projekt är tomt. Saknas miljöhemligheten GCP_PROJEKT?"
  }
}

variable "miljo" {
  description = "Miljön, test eller prod. Schemat finns bara i prod (R24 punkt 11 och 13)."
  type        = string

  validation {
    condition     = contains(["test", "prod"], var.miljo)
    error_message = "miljo ska vara test eller prod."
  }
}

variable "larmkanal" {
  description = "Mejlkanalens fullständiga namn i Cloud Monitoring (R24 punkt 11 och 13)."
  type        = string
  sensitive   = true

  validation {
    condition     = var.larmkanal != ""
    error_message = "larmkanal är tom. Saknas miljöhemligheten LARMKANAL?"
  }
}

variable "delad_enhet" {
  description = "Id för miljöns delade enhet i Drive."
  type        = string
  sensitive   = true

  validation {
    condition     = var.delad_enhet != ""
    error_message = "delad_enhet är tomt. Saknas miljöhemligheten DELAD_ENHET?"
  }
}

variable "container" {
  description = "Jobbets container i miljöns register, med digest (R24 punkt 6)."
  type        = string

  validation {
    condition     = can(regex("@sha256:[0-9a-f]{64}$", var.container))
    error_message = "container ska anges med sin digest, <register>/<namn>@sha256:<64 hextecken>."
  }
}
