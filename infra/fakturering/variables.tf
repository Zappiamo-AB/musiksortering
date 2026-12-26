# Värdena står i fakturering.tfvars, som git ignorerar (R13 punkt 6).
# Se exempel.tfvars.example.

variable "faktureringskonto" {
  description = "Faktureringskontots id."
  type        = string
}

variable "projektnummer" {
  description = "Numren på projekten för test och prod, som budgeten omfattar."
  type        = list(string)
}

variable "kanalprojekt" {
  description = "Id för prod-projektet, där mejlkanalen ligger."
  type        = string
}

variable "gruppadress" {
  description = "Gruppadressen i Workspace som får budgetlarmet."
  type        = string
}
