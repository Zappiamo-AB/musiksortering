# Värdet står i <miljö>.tfvars, som git ignorerar (R13 punkt 6).
# Se exempel.tfvars.example.

variable "projekt" {
  description = "Id för miljöns GCP-projekt, test eller prod."
  type        = string
}
