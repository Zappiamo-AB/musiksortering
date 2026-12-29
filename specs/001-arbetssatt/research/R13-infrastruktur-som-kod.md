# R13. Infrastruktur som kod med OpenTofu (2026-12-25)

Del av [research för 001-arbetssatt](../research.md). Uppgift T053, issue #14.

**Bakgrund**: Constitution VII kräver att all infrastruktur definieras som kod, och att manuella
steg är engångssteg i `docs/drift.md`. Ingen plan har valt verktyget, och #14 (projekt och
budgetlarm), #15 (drift utan nyckelfiler), #16 (CI och OIDC) och #17 (testmiljö) behöver samma
val. R1 bestämmer regionen och att loggarnas förvalda plats sätts innan projekten skapas.

**Beslut** (ägarens beslut 2026-12-25):

1. **Verktyget** är OpenTofu, lägst 1.13.13, med providern `hashicorp/google`.
   `required_version = ">= 1.13.13"` anger den lägsta versionen, providerns version låses i
   koden, och `.terraform.lock.hcl` committas. En lägsta version i stället för en exakt version,
   eftersom Homebrew alltid installerar den senaste versionen och inte kan välja en äldre. OpenTofu installeras
   utanför projektet med Homebrew (`brew install opentofu`), eftersom det är ett fristående
   program och inte ett npm-paket. I CI installeras det med `opentofu/setup-opentofu` v2.0.2, låst med commitens
   SHA som organisationen kräver, och exakt 1.13.13. Actionen är tillagd bland Zappiamo-AB:s
   tillåtna actions (`docs/drift.md`). `make install` och `make check` kontrollerar att `tofu` finns i lägst
   den versionen, på samma sätt som för Python (R9 punkt 9). Den lägsta versionen höjs i
   `Makefile`, `versions.tf` och `ci.yml` samtidigt.
2. **Tillståndet** lagras i en GCS-bucket i `europe-north2` i varje projekt, en för test och en
   för prod. Inget tredje projekt skapas. Bucketarna har enhetlig åtkomst på bucketnivå, skydd
   mot publik åtkomst och versionshantering, eftersom tillståndet innehåller gruppadressen.
3. **Engångssteg med gcloud**, i den här ordningen, med datum och vem i `docs/drift.md`:
   1. Organisationens förvalda plats för loggar sätts till `europe-north2`
      (`gcloud logging settings update --organization=… --storage-location=europe-north2`).
   2. Projekten för test och prod skapas och kopplas till faktureringskontot.
   3. Att projektens `_Default` och `_Required` ligger i `europe-north2` kontrolleras
      (`gcloud logging buckets list`).
   4. State-bucketen skapas i varje projekt med `gcloud storage buckets create` (inte
      `gsutil`, som inte längre ingår i gcloud efter mars 2027), och de API:er som koden behöver
      slås på (bland annat `billingbudgets.googleapis.com` och `monitoring.googleapis.com`).
   5. ADC:s kvotprojekt sätts till prod-projektet
      (`gcloud auth application-default set-quota-project`), eftersom budget-API:t med
      användarens ADC kräver ett projekt att debitera anropen mot.

   Stegen görs för hand eftersom tillståndet inte kan ligga i en bucket som ännu inte finns, och
   eftersom organisationsinställningen gäller hela Zappiamo, inte bara det här projektet.
4. **Budgeten** är en enda budget på faktureringskontot som omfattar båda projekten:
   10 kr per månad, med larm vid 50 % och 100 % av den faktiska kostnaden. Valutan måste vara
   faktureringskontots. Om kontot inte är i SEK beslutar ägaren beloppet innan budgeten skapas.
   Budgeten och mejlkanalen ligger i en egen rotmodul, `infra/fakturering/`, med tillståndet i
   prod-bucketen. Kanalen ligger i prod-projektet.
5. **Mottagaren** av larmet är driftgruppens adress i Zappiamos Workspace, eftersom ett
   överskridet budgetlarm oftast betyder att något i molnet beter sig fel och driften kan
   åtgärda det. Ekonomins frågor (fakturor och bokföring) hör inte hit. Larmet skickas via en
   mejlkanal i Cloud Monitoring, och faktureringsadministratörerna får det också (förvalet).
   Gruppen måste ta emot mejl utifrån. Adressen provas med ett mejl från en adress utanför
   Zappiamo innan budgeten skapas med `tofu apply` (constitution VII), eftersom Cloud Monitoring
   inte har något provmejl för mejlkanaler.
6. **Miljöns id ligger aldrig i repot**: organisationens, faktureringskontots och projektens id,
   bucketnamnen och gruppadressen läses från lokala filer som git ignorerar (`*.tfvars` och
   `*.backend.hcl` under `infra/`). I CI läses projektets id och state-bucketen från
   miljöhemligheter (R15 punkt 6). En sparad plan (`*.tfplan` under `infra/`) innehåller samma
   värden i klartext och ignoreras också. Ett prov visar att git ignorerar filerna.
7. **Prov**: `make check` kör `tofu fmt -check`, `tofu validate` och `tofu test` med en
   mockad provider, så att CI inte behöver nå GCP. Testerna kontrollerar budgetens belopp,
   gränser, filter och kanal. De ligger i `tests/infra/fakturering/`, som är testskrivarens
   område, och körs med `tofu test -test-directory=…`. `tofu test` har en total tidsgräns
   genom `scripts/tidsgrans.py` (constitution II). Ett prov visar att `make check` faller på
   en felformaterad fil. `tofu init` hämtar providern från `registry.opentofu.org` och
   `github.com`, som skickar vidare till `release-assets.githubusercontent.com`. Värdarna står i
   `natverk.vardar` i `agent/projekt.json`, så att `make check` kan bli grön i en autonom
   session.
8. **Per miljö** skrivs ingen rotmodul i #14 (YAGNI). Den kommer med Cloud Run-jobbet och OIDC
   i #16 och #17.

Underlag, kontrollerat 2026-12-25:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Loggarnas förvalda plats | `gcloud logging settings update --organization=ORGANIZATION_ID --storage-location=LOCATION`. Gäller bara resurser som skapas efteråt. Kräver `logging.settings.get` och `logging.settings.update` på organisationen | docs.cloud.google.com/logging/docs/default-settings |
| Budget i providern | `google_billing_budget`: `budget_filter.projects` tar flera projekt, `threshold_percent` 0.5 = 50 %, högst 5 kanaler i `all_updates_rule.monitoring_notification_channels`, valutan måste vara faktureringskontots. Med användarens ADC krävs `billing_project` och `user_project_override` | github.com/hashicorp/terraform-provider-google, website/docs/r/billing_budget.html.markdown |
| Budget-API:t | `billingbudgets.googleapis.com` slås på i projektet som anropar API:t. Den som anropar behöver Billing Account Administrator | docs.cloud.google.com/billing/docs/how-to/budget-api-setup |
| Mottagare | Bara mejlkanaler i Cloud Monitoring, högst fem per budget. Ett mejl som inte kan levereras ger inget fel | docs.cloud.google.com/billing/docs/how-to/budgets-notification-recipients |
| Prov av mejlkanal | Mejlkanaler har inget steg för verifiering och ingen knapp för provmeddelande (sådana finns bara för SMS, Slack, Pub/Sub och webhooks) | docs.cloud.google.com/monitoring/support/notification-options |
| OpenTofu | 1.13.13 är den senaste versionen (2026-12-22). Homebrew-formeln `opentofu` har samma version. GCS-backenden har låsning. `tofu test` har `mock_provider` och `override_resource` | github.com/opentofu/opentofu/releases, formulae.brew.sh/formula/opentofu, opentofu.org/docs/language/settings/backends/gcs, opentofu.org/docs/cli/commands/test |
| CI | `opentofu/setup-opentofu` låser versionen med `tofu_version` och underhålls av communityn. v2.0.2 är den senaste versionen | github.com/opentofu/setup-opentofu |
| Providerns nedladdning | `tofu init` frågar `registry.opentofu.org` och laddar ner `opentofu/terraform-provider-google` från `github.com`, som skickar vidare till `release-assets.githubusercontent.com` | `TF_LOG=debug tofu init` och `curl -I` 2026-12-25 |
| Providern | `hashicorp/google` 8.12.0 (2026-11-17) | github.com/hashicorp/terraform-provider-google/releases |
| Dependabot | Har ekosystemet `opentofu`, men inga säkerhetsuppdateringar. Om det också uppdaterar `.terraform.lock.hcl` är inte kontrollerat. Det hör till #3 | docs.github.com: supported-ecosystems-and-repositories |
| Testkatalogen | `tofu test -test-directory=path` sätter katalogen för testerna, förval `tests` | `tofu test -help` i OpenTofu 1.13.13 |
| gsutil | Ingår inte i gcloud efter mars 2027. `gcloud storage` ersätter det | docs.cloud.google.com/storage/docs/gsutil-transition-to-gcloud |
| gcloud | Den senaste versionen är 596.0.2 (2026-12-23). Ägarens maskin har uppdaterats från 462.0.0 till 596.0.2 (2026-12-25) | docs.cloud.google.com/sdk/docs/release-notes |

**Motivering**: OpenTofu använder samma språk och samma provider som Terraform, och Googles
provider täcker projekt, budgetar, Cloud Run, Scheduler och federerade identiteter. Licensen
(MPL) är öppen. En state-bucket i varje projekt håller test och prod isär utan ett tredje
projekt att förvalta. En gemensam budget motsvarar kostnadsmålet, som gäller hela tjänsten.
En gruppadress gör att larmet inte hänger på en person.

**Alternativ som övervägdes**:

- **Terraform**: samma språk och provider, men licensen är BSL. Valdes bort eftersom OpenTofu
  ger samma sak med öppen licens.
- **Pulumi i TypeScript**: samma språk som domänkoden, men det kräver ett eget CLI och en egen
  backend för tillståndet, och det blir fler rörliga delar.
- **gcloud-skript**: enklast, men inget tillstånd och ingen förhandsvisning av ändringar.
- **Ett tredje projekt för tillståndet och CI-identiteten**: renare åtskillnad, men ett projekt
  till att förvalta, och det behövs inte för två miljöer.
- **En budget per projekt**: två larm och ett delat belopp, utan vinst när kostnadsmålet gäller
  helheten.
- **Ägarens egen adress eller bara faktureringsadministratörerna**: larmet skulle hänga på en
  person.
