# Värdet för miljöhemligheten LARMKANAL i test: tofu output -raw larmkanal (R24 punkt 13).
output "larmkanal" {
  description = "Mejlkanalens fullständiga namn i test. Null i prod, där den ligger i infra/fakturering/."
  value       = one(google_monitoring_notification_channel.larm[*].name)
  sensitive   = true
}
