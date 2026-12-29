# R14. Drift utan nyckelfiler (2026-12-27)

Del av [research för 001-arbetssatt](../research.md). Uppgift T138, issue #15, fas-kort #63.

**Bakgrund**: R1 bestämmer att jobbet kör med ett eget tjänstekonto utan lagrade nycklar, som
medlem i en delad enhet utan domänomfattande delegering. R22 punkt 8 i spec 002 förutsätter att
kontot har rollen *Innehållshanterare* i båda delade enheterna, och att det inte är kontrollerat
att rollen räcker. `contracts/jobbet.md` lämnar rollen till #15. Constitution VI kräver en egen
delad enhet för testmiljön, och VIII att sorteringen aldrig raderar.

**Beslut** (ägarens beslut 2026-12-27):

1. **Tjänstekontot** heter `sortering-jobb` och skapas med OpenTofu i både test- och
   prod-projektet, i rotmodulen `infra/sortering/`. Modulen har ett tillstånd per miljö, i
   miljöns egen state-bucket (R13 punkt 2), och väljer miljö med `-backend-config` och
   `-var-file` som git ignorerar (R13 punkt 6). Modulen slår också på `iam.googleapis.com`,
   som krävs för att skapa kontot, och `drive.googleapis.com`. Ingen av dem stängs av vid
   `tofu destroy`, eftersom andra resurser i projektet kan bero på dem. Providern läser
   API:erna genom `cloudresourcemanager.googleapis.com`, som därför slås på för hand i båda
   projekten före första `tofu apply` (engångssteg, som R13 punkt 3.4). Det kan inte ligga i
   modulen, eftersom providern behöver det redan för att slå på API:er (2026-12-27).
   Ingen resurs `google_service_account_key` finns i `infra/`, och ett prov visar det.
   T064 i spec 002 bygger vidare på samma modul med jobbet (ägarens beslut 2026-12-27).
2. **Inga nycklar**: jobbet får sina uppgifter från det tjänstekonto som knyts till jobbet
   i Cloud Run, via metadataservern och ADC. Domänomfattande delegering används inte (R1).
   Provat i det driftsatta jobbet i test 2026-12-29: en token från metadataservern har scopet
   för Drive redan som förval, och också när scopet begärs med `scopes`, med eller utan
   `enforce_scopes=true`. Alla tre når den delade testenheten (T163 i spec 002).
3. **Organisationspolicyn** mot nycklar kontrolleras och loggas i `docs/drift.md`, men skrivs
   inte som kod, eftersom den gäller hela Zappiamo (som R13 punkt 3) (ägarens beslut
   2026-12-27). Kontrollerat 2026-12-27: `iam.disableServiceAccountKeyCreation` och
   `iam.disableServiceAccountKeyUpload` är påtvingade på organisationen, i den äldre varianten
   och inte som `iam.managed.disableServiceAccountKeyCreation`. De hindrar samma sak, och provet
   i punkt 7 visar att de håller.
4. **Rollen** i den delade enheten är *Innehållshanterare* (`fileOrganizer`), den lägsta roll
   som får flytta inom enheten. Rollen får också lägga filer i papperskorgen, där de kan
   återställas i 30 dagar, men inte radera för gott. Ägaren godtar det (2026-12-27): skyddet
   mot att lägga i papperskorgen ligger i koden, som aldrig anropar trash eller delete
   (constitution VIII, `contracts/jobbet.md`).
5. **Medlemskapet** läggs till för hand i Drive, eftersom Drive inte styrs av OpenTofus
   Google-provider: test-projektets konto i den delade enheten *Musiksortering testmiljö* och
   prod-projektets konto i den delade enheten *Musiksortering*. Drive varnade för att
   adresserna ligger utanför organisationen men lade till dem efter ägarens bekräftelse,
   utan att någon inställning ändrades (2026-12-28).
   Den riktiga enheten var tidigare en delad mapp i ägarens Min enhet. Ägaren, som ägde alla
   filer, skapade den delade enheten *Musiksortering* och flyttade innehållet till dess rot
   (T144, ägarens önskemål 2026-12-28). Inställningen för migrering till delade enheter var
   redan påslagen.
6. **Den delade testenheten** *Musiksortering testmiljö* skapades av ägaren 2026-12-27 med
   mapparna `Osorterat` och `Sorterat`. Röktestet bygger sina påhittade filer själv
   (R23 punkt 6).
7. **Provet av det förbjudna**, en gång i testmiljön efter ägarens ja, loggat i
   `docs/drift.md`. Förberedelse: ägaren får rollen Service Account Token Creator på bara
   test-kontot. `iamcredentials.googleapis.com` slogs på automatiskt med `iam.googleapis.com`
   och får vara kvar (2026-12-27). Ägaren hämtar en
   kortlivad token för kontot med REST-anropet `generateAccessToken` och scopet för Drive,
   eftersom `gcloud auth print-access-token` inte kan välja scope. Ingen nyckel skapas. Med
   token skapas en mapp i den delade testenheten, en påhittad fil laddas upp och flyttas och
   läggs i papperskorgen, och därefter ska ett försök att radera den för gott nekas. Ett försök
   att skapa en nyckel för kontot ska nekas av policyn. Efteråt tas rollen bort, och det
   kontrolleras. Utfört 2026-12-28 (`docs/drift.md`): allt tillåtet gick igenom, radering för
   gott gav 404 med filen kvar i papperskorgen, tömning av papperskorgen gav 403 och
   nyckelskapandet nekades av policyn. Drive svarar alltså 404, inte 403, när kontot försöker
   radera en fil för gott.
8. **DJ:arna** får åtkomst till *Musiksortering* genom en egen DJ-grupp i Workspace, utan
   säkerhetsetikett och med externa medlemmar tillåtna, med rollen *Innehållshanterare*.
   *Bidragsgivare* ger bara läsrätt i Google Drive för datorn, som DJ:arna synkar med, och då
   kan de varken lägga filer i `Osorterat` eller skriva cue points. DJ:arna kan därmed flytta
   och lägga i papperskorgen, men bara ägaren, som *Administratör*, kan radera för gott
   (ägarens beslut 2026-12-28). Bytet av synkens källa är #79.

Underlag, kontrollerat 2026-12-27:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| *Innehållshanterare* | Får skapa och lägga till filer, skapa mappar, flytta inom enheten, lägga i och återställa från papperskorgen. Får inte radera för gott | support.google.com/a/users/answer/12380484, developers.google.com/workspace/drive/api/guides/ref-roles |
| *Bidragsgivare* | Får lägga till filer men inte flytta inom enheten eller lägga i papperskorgen | samma |
| Radera för gott | Bara *Administratör* (`organizer`) | samma |
| Externa medlemmar | "If your organization allows, you can add external people to a shared drive". Inget om tjänstekonton | support.google.com/a/users/answer/9310249 |
| Policyn | `iam.managed.disableServiceAccountKeyCreation` och `iam.disableServiceAccountKeyUpload` gäller som förval för organisationer skapade från 2024-05-03. Den förvaltade varianten rekommenderas | docs.cloud.google.com/resource-manager/docs/secure-by-default-organizations, docs.cloud.google.com/resource-manager/docs/organization-policy/restricting-service-accounts |
| Ändra policyn | Kräver `orgpolicy.policy.set`, som varken Owner eller Editor har | docs.cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys |
| Kontrollera policyn | `gcloud resource-manager org-policies list --organization=…` | docs.cloud.google.com/resource-manager/docs/secure-by-default-organizations |
| Skapa tjänstekonton | Kräver att IAM-API:t är påslaget i projektet | docs.cloud.google.com/iam/docs/service-accounts-create |
| Impersonering | Service Account Credentials API påslaget "in the project that you're operating in". Rollen `roles/iam.serviceAccountTokenCreator` ges på det enskilda kontot. `generateAccessToken` tar en lista med scope | docs.cloud.google.com/docs/authentication/use-service-account-impersonation, docs.cloud.google.com/iam/docs/create-short-lived-credentials-direct |
| `gcloud auth print-access-token` | Har bara `--lifetime`, ingen flagga för scope | docs.cloud.google.com/sdk/gcloud/reference/auth/print-access-token |
| Drive för datorn | "In Google Drive for desktop or files in the Chrome OS Files app, Contributor access gives only read access to files." För att skapa, ladda upp och redigera krävs Content manager eller Manager | support.google.com/a/users/answer/12380484, support.google.com/a/users/answer/9310249 |
| Flytta en mapp till en delad enhet | Bara *Administratör* i den delade enheten. Den delade enheten blir ägare. Filer som andra äger flyttas inte | support.google.com/a/users/answer/9310154, knowledge.workspace.google.com/admin/drive/move-your-organizations-content-to-shared-drives |
| Säkerhetsgrupper | Etiketten är permanent och begränsar medlemskapet. Den behövs för admin-policyer, inte för delning | knowledge.workspace.google.com/admin/groups/control-access-to-sensitive-data-with-security-groups |
| Providerns API-resurser | `google_project_service` fick 403 "Cloud Resource Manager API has not been used in project … or it is disabled" tills det API:t slogs på | `tofu apply` 2026-12-27 |
| Uppgifter utan nyckel | "Attach a user-managed service account to the resource and use ADC to authenticate" | docs.cloud.google.com/docs/authentication |

**Inte kontrollerat**:

- Om DJ:ar med privata konton når den delade enheten genom gruppen utan att enheten tillåter
  åtkomst utifrån. Visar sig när en sådan DJ synkar (#79).
- Om Google utfäster att en token i Cloud Run har scopet för Drive. Provet i punkt 2 visar att
  den har det, men dokumentationen för Cloud Run säger inget om scope (kontrollerat 2026-12-29).

**Motivering**: Ett tjänstekonto knutet till resursen har inga hemligheter att läcka eller
rotera. Medlemskap i en delad enhet begränsar åtkomsten till just den enheten, medan
domänomfattande delegering skulle ge åtkomst till användarnas Drive. Rollen *Bidragsgivare*
skulle ta bort möjligheten att lägga i papperskorgen men kan inte flytta, så sorteringen skulle
inte fungera. Ett eget konto per projekt håller test och prod isär.

**Alternativ som övervägdes**:

- **Domänomfattande delegering**: ger bredare åtkomst än som behövs (R1).
- **Nyckelfil i Secret Manager**: en hemlighet att rotera och skydda, i strid med #15.
- **Rollen Bidragsgivare**: kan inte flytta inom enheten.
- **En egen rotmodul för identiteten** (`infra/identitet/`): ett tillstånd till att förvalta,
  och jobbet behöver ändå kontot i samma modul.
- **DJ:arna som Bidragsgivare**: kan inte lägga till filer eller skriva cue points via Drive
  för datorn.
- **djpiggvar-gruppen för DJ:arna**: den tar emot bokningsmejl och vem som helst kan posta
  till den, så åtkomst till musiken och mejl skulle blandas.
- **Policyn som kod** (`google_org_policy_policy`): gäller hela organisationen och kräver
  `orgpolicy.policyAdmin` vid varje `tofu apply`.
