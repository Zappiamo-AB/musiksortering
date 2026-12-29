# R15. CI-driftsättning med OIDC (2026-12-28)

Del av [research för 001-arbetssatt](../research.md). Uppgift T145, issue #16, fas-kort #63.

**Bakgrund**: Constitution VI säger att en merge till `main` driftsätter till test och sedan prod,
och att kedjan (CI, OIDC, rättigheter) provas med en tom ändring innan riktig kod mergas. R7
punkt 4 låser den federerade identiteten till repot och till `main`. R13 punkt 8 lämnade
rotmodulen per miljö till #16 och #17. R14 skapade jobbets tjänstekonto i `infra/sortering/`.
Jobbet, registret och containern hör till T064–T065 i spec 002, och röktestet till #17.

**Beslut** (ägarens beslut 2026-12-28):

1. **Omfattning**: #16 bygger kedjan, inte jobbet. Efter en merge till `main` loggar CI in i
   GCP med OIDC och kör `tofu plan` och `tofu apply` för `infra/sortering/`, först i test och
   sedan i prod. Den tomma ändringen är en merge utan ändringar i `infra/`: kedjan går igenom och
   `apply` ändrar ingenting. Röktestet läggs mellan test och prod i #17 (R23).
2. **Egen rotmodul `infra/ci/`** med identiteten, som bara ägaren kör lokalt. Om identiteten låg
   i `infra/sortering/` skulle CI behöva rätten att ändra IAM för att köra `apply` på sina egna
   rollbindningar, och då kunna ge sig själv vilken roll som helst. Modulen har ett tillstånd per
   miljö i miljöns state-bucket med prefixet `ci`, och väljer miljö med `-backend-config` och
   `-var-file` som git ignorerar (R13 punkt 2 och 6), som `infra/sortering/`.
3. **En pool per projekt**: test och prod har var sin pool för federerade identiteter med en
   provider för GitHub, inte ett eget projekt för poolerna som Google föreslår. Det följer R13:
   inget tredje projekt, och test och prod hålls isär. Poolen och providern heter `github`.
   Modulen slår på `sts.googleapis.com` och `iamcredentials.googleapis.com`, utan att stänga av
   dem vid `tofu destroy` (som R14 punkt 1). IAM och Cloud Resource Manager är redan påslagna
   (R14).
4. **Tjänstekonto för driftsättningen** (väg B, ägarens beslut 2026-12-28): CI tar identiteten
   för kontot `sortering-ci` i miljöns projekt, i stället för att få roller direkt på den
   federerade identiteten. Cloud Run stöder inte direkt åtkomst, och T065 driftsätter jobbet i
   Cloud Run. Ett sätt att logga in räcker då för hela kedjan. Den federerade identiteten får
   bara `roles/iam.workloadIdentityUser` på kontot, och kontot får rollerna. Kontot har ingen
   nyckel: policyn hindrar att nycklar skapas (R14 punkt 3), och ingen resurs
   `google_service_account_key` finns i `infra/` (provet från T139 gäller också `infra/ci/`).
5. **Villkoret** i providern kräver `repository_owner_id`, `repository_id` och
   `ref == 'refs/heads/main'` i GitHubs token, och att `environment` är miljöns namn (`test` i
   test-projektet, `prod` i prod-projektet). De numeriska id:na används i stället för namnen,
   som Google varnar för. Villkoret läser claims för sig, inte `sub`, eftersom `sub` saknar gren
   när jobbet använder en miljö. Mappningen är `google.subject = assertion.sub` och attribut för
   claims i villkoret. Rollen på kontot ges till `principalSet` med `attribute.repository_id`.
   Repots och organisationens id står i `<miljö>.tfvars`, inte i koden (R7 punkt 3).
6. **GitHub-miljöerna** `test` och `prod` får bara användas av `main`, utan krav på
   godkännande, eftersom en merge driftsätter (constitution VI). Varje miljö har fyra
   miljöhemligheter för sitt projekt: `GCP_WIF_PROVIDER` (providerns namn), `GCP_CI_KONTO`
   (kontots adress), `GCP_PROJEKT` (projektets id) och `GCP_STATE_BUCKET` (state-bucketen).
   De är identifierare, inte hemligheter (R7 punkt 3), och ligger som hemligheter bara för att
   GitHub ska maskera dem i den publika loggen. De ger ingen åtkomst och roteras därför inte
   (ägarens beslut 2026-12-28, #85; dessförinnan var de variabler).
   Projektets nummer finns bara inne i providerns namn, och GitHub maskerar i huvudsak exakta
   träffar. Första steget i varje jobb tar därför ut numret ur providerns namn och maskerar det
   med `::add-mask::`, och stannar om numret inte går att läsa. En ny identifierare som
   arbetsflödet behöver, till exempel i T064, blir också en miljöhemlighet. Miljön `test` har
   därför också `DELAD_ENHET`, som röktestet läser (R23 punkt 5). Från T064 har även `prod` den,
   eftersom jobbet får den som miljövariabel (R24 punkt 4 i spec 002).
7. **Rollerna nu** är bara de som `infra/sortering/` behöver för en `apply` utan ändringar
   (ägarens beslut 2026-12-28): `roles/storage.objectAdmin` på miljöns state-bucket, för
   tillståndet och låset, med villkoret
   `resource.type == "storage.googleapis.com/Bucket" || resource.name.startsWith("projects/_/buckets/<bucket>/objects/sortering/")`,
   `roles/iam.serviceAccountViewer` och
   `roles/serviceusage.serviceUsageConsumer` på projektet, för att läsa kontot och API:erna och
   för `user_project_override` i providern. T064 lägger till rollerna för jobbet och registret,
   bland dem `roles/iam.serviceAccountUser` på `sortering-jobb` (R24 punkt 1 och 2 i spec 002, som
   också lägger registret i `infra/ci/`).
   Villkoret (ägarens beslut 2026-12-28, efter förgranskningen av #82): prods state-bucket har
   också tillståndet för `infra/fakturering/`, med budgeten och faktureringskontot, och båda
   bucketarna har tillståndet för `infra/ci/`. Villkoret låter CI läsa och skriva bara under
   `sortering/`. Listningen ges på nivån för hela bucketen och kan inte begränsas till ett
   prefix, så CI ser objektens namn men inte innehållet. Backenden behöver listningen för att
   hitta tillståndet.
8. **Arbetsflödet** `.github/workflows/driftsatt.yml` körs vid varje push till `main`, också när
   bara dokumentation ändras, så att kedjan provas ofta. Avbockningens commits har `[skip ci]`
   och driftsätter inte. Körningarna ligger i en `concurrency`-grupp utan
   `cancel-in-progress`, så att två `apply` aldrig krockar och en påbörjad körning inte
   avbryts. Gruppen håller bara en väntande körning, och en nyare ersätter den: den senaste
   `main` driftsätts alltid, men inte varje commit. Jobbet `test` kör före `prod`, och varje
   jobb har `timeout-minutes`, så att en `apply` som hänger inte håller låset i state-bucketen och
   blockerar nästa driftsättning. Bara de jobben och röktestet mellan dem (R23 punkt 3) har
   `id-token: write`. Inget `pull_request` eller `pull_request_target` (R7 punkt 5). Alla actions
   är SHA-låsta (organisationens krav), bland dem `google-github-actions/auth` v3.1.0
   (`9f7340860df7cdfaba9f643d21e26ff0024a5e77`), och OpenTofu är låst till samma version som i
   `ci.yml`. Utcheckningen sparar inte jobbets token.
9. **Engångsstegen**, efter ägarens ja, loggade i `docs/drift.md`: `tofu apply` lokalt för
   `infra/ci/` i test och prod, `google-github-actions/auth@*` bland organisationens tillåtna
   actions, och miljöerna `test` och `prod` med sina miljöhemligheter och grenpolicyn `main`.
10. **Provet av det förbjudna** (ägarens beslut 2026-12-28), efter ägarens ja, loggat i
    `docs/drift.md`. Det har tre lager:
    - **Villkoret**, varje del för sig, prövas i `tofu test` (T146): fel organisation, fel
      repo, en annan gren än `main` och fel miljö ger var för sig falskt.
    - **I molnet**: den tomma ändringen går genom test och prod med en `apply` utan
      ändringar, vilket också visar att `ref` finns i token när jobbet använder en miljö. Ett
      tillfälligt arbetsflöde på en annan gren än `main`, utan miljö, begär en token och
      försöker logga in mot test-poolen, och det nekas av villkoret.
    - **GitHubs grenpolicy**: ett jobb på samma tillfälliga gren som anger `environment: test`
      stoppas av GitHub innan någon token finns.
    - **Villkoret på state-bucketen**, i test: ägaren får tillfälligt rollen Service Account
      Token Creator på bara test-kontot `sortering-ci`, som i R14 punkt 7. Med kontots token går
      det att läsa under `sortering/` men inte under `ci/`. Rollen tas bort efteråt, och det
      kontrolleras.
    En token med rätt miljö men fel gren, eller med miljön `test` mot prod-poolen, går inte att
    få fram utan att försvaga grenpolicyn, så de fallen prövas bara i `tofu test`. Det
    tillfälliga arbetsflödet och grenen tas bort efteråt.

Underlag, kontrollerat 2026-12-28:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Villkor för GitHub | "you must use an attribute condition that restricts access to tokens issued by your GitHub organization" | docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines |
| Namn eller id | Fälten med namn, som `repository` och `repository_owner`, ökar risken för cybersquatting och typosquatting. Använd de numeriska `*_id` | samma |
| Mappning | "At minimum, you should map google.subject to assertion.sub", och claims som används i villkor mappas | samma |
| Direkt åtkomst eller konto | Google rekommenderar direkt åtkomst, men vissa produkter har begränsningar och kräver då att man tar ett kontos identitet | samma |
| Cloud Run | "Cloud Run doesn't support Workload Identity Federation direct resource access. To allow access, use service account impersonation." | docs.cloud.google.com/iam/docs/federated-identity-supported-services |
| Cloud Storage | Federation stöds bara för buckets med enhetlig åtkomst. State-bucketarna har det (R13 punkt 2) | samma |
| Villkor i Cloud Storage | "You must enable uniform bucket-level access on a bucket before adding conditions at the bucket level." Objektens namn är `projects/_/buckets/BUCKET/objects/OBJECT`, med exemplet `resource.name.startsWith('projects/_/buckets/BUCKET_NAME/objects/OBJECT_PREFIX')` | docs.cloud.google.com/storage/docs/access-control/iam |
| Listning | "Since the storage.objects.list permission is granted at the bucket level, you cannot use the resource.name condition attribute to restrict object listing access to a subset of objects in the bucket." | samma |
| API:er | IAM, Resource Manager, Service Account Credentials och Security Token Service påslagna i poolens projekt | docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines |
| Actionen | `google-github-actions/auth` v3.1.0 är den senaste. Kräver `id-token: write`. Med `service_account` tar den kontots identitet. Utcheckningen före actionen | github.com/google-github-actions/auth, `gh api repos/google-github-actions/auth/git/ref/tags/v3.1.0` |
| `sub` med miljö | "The subject claim includes the environment name when the job references an environment", formatet `repo:…:environment:NAMN` | docs.github.com/en/actions/reference/security/oidc |
| Repots `sub` | Repon skapade efter 2026-07-15 har ett oföränderligt `sub` med ägarens och repots id. Repot skapades 2026-12-21 | samma, `gh api repos/Zappiamo-AB/musiksortering` |
| Maskering | "By default, variables render unmasked in your build outputs" (2026-12-28) | docs.github.com/en/actions/concepts/workflows-and-actions/variables |
| Maskeringens gräns | "redaction largely relies on finding an exact match for the specific secret value", och den garanteras inte. Känsliga värden som inte är hemligheter maskeras med `::add-mask::` (2026-12-28) | docs.github.com/en/actions/reference/security/secure-use |
| Saknad hemlighet | Uttrycket ger en tom sträng (2026-12-28) | docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets |

**Inte kontrollerat**:

- Att `ref` finns i token när jobbet använder en miljö. Dokumentationen listar claimet men säger
  inte det uttryckligen. Provet i punkt 10 visar det: `main` med miljö släpps igenom.
- Om tokens från ett konto som CI tar identiteten för räcker för en lång `apply` utan att
  förnyas. Förvalet är en timme. Visar sig med jobbet i T065.
- Att villkoret räcker för backenden: visas av första körningen efter merge. Att det nekar
  `ci/` prövas i test i T150 (punkt 10). Att det nekar `fakturering/` i prod prövas bara i
  `tofu test`.

**Motivering**: Ett konto som CI tar identiteten för fungerar för alla tjänster som kedjan
behöver, också Cloud Run. En egen modul som bara ägaren kör håller rätten att ändra IAM borta
från CI. Villkoret på organisationens och repots id, grenen och miljön gör att bara `main` i
just det här repot får en token för just den miljön. Ett tomt `apply` vid varje merge visar att
kedjan håller utan att den behöver något jobb.

**Alternativ som övervägdes**:

- **Identiteten i `infra/sortering/`**: CI skulle behöva rätten att ändra IAM (punkt 2).
- **Direkt åtkomst för den federerade identiteten**: Cloud Run stöder det inte, så T065 skulle
  behöva ett konto ändå, och CI fick två sätt att logga in (väg A, avböjd 2026-12-28).
- **Ett eget projekt för poolerna**: ett tredje projekt att förvalta (R13).
- **Villkor på `repository` och `repository_owner`**: namnen kan återanvändas (Google).
- **Godkännande före prod**: strider mot att en merge driftsätter (constitution VI).
- **Rollen på hela state-bucketen utan villkor**: CI skulle nå budgetens tillstånd i prod och
  tillståndet för `infra/ci/` (förgranskningen av #82, avböjt 2026-12-28).
- **En egen state-bucket för det som CI förvaltar**: en resurs till per projekt, och
  tillståndet för `infra/sortering/` skulle behöva flyttas (avböjt 2026-12-28).
