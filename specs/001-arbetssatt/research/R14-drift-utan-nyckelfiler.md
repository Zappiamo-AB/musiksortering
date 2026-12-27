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
   `tofu destroy`, eftersom andra resurser i projektet kan bero på dem.
   Ingen resurs `google_service_account_key` finns i `infra/`, och ett prov visar det.
   T064 i spec 002 bygger vidare på samma modul med jobbet (ägarens beslut 2026-12-27).
2. **Inga nycklar**: jobbet får sina uppgifter från det tjänstekonto som knyts till jobbet
   i Cloud Run, via metadataservern och ADC. Domänomfattande delegering används inte (R1).
3. **Organisationspolicyn** `iam.managed.disableServiceAccountKeyCreation` och
   `iam.disableServiceAccountKeyUpload` kontrolleras och loggas i `docs/drift.md`, men skrivs
   inte som kod, eftersom den gäller hela Zappiamo (som R13 punkt 3). Den gäller som förval i
   organisationer skapade från 2024-05-03. Gäller den inte slår ägaren på den som engångssteg,
   vilket kräver `roles/orgpolicy.policyAdmin` (ägarens beslut 2026-12-27).
4. **Rollen** i den delade enheten är *Innehållshanterare* (`fileOrganizer`), den lägsta roll
   som får flytta inom enheten. Rollen får också lägga filer i papperskorgen, där de kan
   återställas i 30 dagar, men inte radera för gott. Ägaren godtar det (2026-12-27): skyddet
   mot att lägga i papperskorgen ligger i koden, som aldrig anropar trash eller delete
   (constitution VIII, `contracts/jobbet.md`).
5. **Medlemskapet** läggs till för hand i Drive, eftersom Drive inte styrs av OpenTofus
   Google-provider: test-projektets konto i den delade enheten *Musiksortering testmiljö* och
   prod-projektets konto i den riktiga enheten. Om Drive kräver att externa medlemmar släpps
   in ändrar ägaren, som är administratör i Workspace, den inställningen och loggar vad som
   krävdes.
6. **Den delade testenheten** *Musiksortering testmiljö* skapades av ägaren 2026-12-27 med
   mapparna `Osorterat` och `Sorterat`. Påhittade ljudfiler och röktestet hör till #17.
7. **Provet av det förbjudna**, en gång i testmiljön efter ägarens ja, loggat i
   `docs/drift.md`. Förberedelser: `iamcredentials.googleapis.com` slås på i test-projektet,
   och ägaren får rollen Service Account Token Creator på bara test-kontot. Ägaren hämtar en
   kortlivad token för kontot med REST-anropet `generateAccessToken` och scopet för Drive,
   eftersom `gcloud auth print-access-token` inte kan välja scope. Ingen nyckel skapas. Med
   token skapas en mapp i den delade testenheten, en påhittad fil laddas upp och flyttas och
   läggs i papperskorgen, och därefter ska ett försök att radera den för gott nekas. Ett försök
   att skapa en nyckel för kontot ska nekas av policyn. Efteråt tas rollen bort och API:t
   stängs av, och båda kontrolleras.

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
| Uppgifter utan nyckel | "Attach a user-managed service account to the resource and use ADC to authenticate" | docs.cloud.google.com/docs/authentication |

**Inte kontrollerat**:

- Om ett tjänstekonto räknas som extern medlem i en delad enhet. Prövas när medlemskapet läggs
  till (punkt 5).
- Vilka OAuth-scope en token från metadataservern i Cloud Run har, och om scopet för Drive går
  att begära där. Dokumentationen för Cloud Run säger det inte. Prövas med det driftsatta
  jobbet i #17. Provet i punkt 7 begär scopet för Drive vid impersoneringen och prövar därför
  bara rollen, inte Cloud Run.
- Om Drive godtar en token för tjänstekontot med scopet för Drive. Det visar provet i punkt 7.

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
- **Policyn som kod** (`google_org_policy_policy`): gäller hela organisationen och kräver
  `orgpolicy.policyAdmin` vid varje `tofu apply`.
