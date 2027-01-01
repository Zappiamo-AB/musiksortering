# Drift av Musiksortering

Engångssteg som inte kan göras i kod. Bocka av och skriv datum när ett steg är gjort.
Skriv aldrig hemligheter här.

## 1. Molnkonto

- [x] Organisationens förvalda plats för loggar: `europe-north2`, före projekten (2026-12-25, R1, R13, #14)
- [x] GCP-projekt för test och prod, kopplade till faktureringskontot, med loggarna i
      `europe-north2` (2026-12-25, R1, R13, #14)
- [x] State-bucket för OpenTofu i varje projekt, i `europe-north2`, med enhetlig åtkomst, skydd
      mot publik åtkomst och versionshantering (2026-12-25, R13 punkt 2, #14)
- [x] API:erna för lagring (båda projekten), budgetar, fakturering och Monitoring (prod), och
      ADC:s kvotprojekt satt till prod-projektet (2026-12-25, R13 punkt 3, #14)
- [x] Organisationens policy mot nycklar för tjänstekonton kontrollerad: skapande och uppladdning
      av nycklar är påtvingat avstängda (2026-12-27, R14 punkt 3, #15)
- [x] Cloud Resource Manager API påslaget i båda projekten, före första `tofu apply` för
      `infra/sortering/` (2026-12-27, R14 punkt 1, #15)
- [x] Jobbets tjänstekonto `sortering-jobb` och API:erna för IAM och Drive skapade med OpenTofu i
      test och prod (2026-12-27, R14 punkt 1, #15)
- [x] Identiteten för CI-driftsättningen i `infra/ci/`: poolen och providern `github`, kontot
      `sortering-ci` och dess roller, skapade med OpenTofu i test och prod (2026-12-28,
      R15 punkt 2–5 och 7, #16)
- [x] API:erna för Cloud Run och Artifact Registry, registret `sortering` med gallring och CI:s
      roller för jobbet, registret och röktestet, skapade med OpenTofu i `infra/ci/` i test och
      prod (2026-12-29, R24 punkt 1, 2, 7 och 10 i spec 002, #70)
- [x] Jobbet `sortering` driftsatt av CI i test och prod, utan schema, och kört med slutkod 0 i
      båda (2026-12-29, R24 punkt 3, 8 och 9 i spec 002, #70)
- [x] Rollerna, API:erna, testmiljöns mejlkanal, schemats konto, revisionsbucketen och sinken i
      `infra/ci/`, körda av ägaren i test och sedan prod före mergen av PR C (2026-12-30, R24 punkt 11
      och 13 i spec 002, #71)

Identiteten för CI ändras bara av ägaren, lokalt, i `infra/ci/` (R15 punkt 2). Värdena står i
de lokala filerna `<miljö>.tfvars` och `<miljö>.backend.hcl`, som skapas ur exempelfilerna och
som git ignorerar, liksom den sparade planen:

```fish
tofu -chdir=infra/ci init -reconfigure -backend-config=test.backend.hcl
tofu -chdir=infra/ci plan -var-file=test.tfvars -out=test.tfplan
tofu -chdir=infra/ci apply test.tfplan
rm infra/ci/test.tfplan
```

Samma sak för prod med `prod` i filnamnen. `-reconfigure` behövs när miljön byts.

## 2. Domän och certifikat

Ingen domän behövs: jobbet har ingen publik adress (R1).

## 3. GitHub

- [x] Ruleset `main` (finns 2026-12-22)
- [x] Automatisk borttagning av grenar (finns 2026-12-22)
- [x] Projektboarden *musiksortering spec-kit*, nummer 2 hos Zappiamo-AB (2026-12-22)
- [x] Boardens inbyggda arbetsflöden (2027-01-01, #7)
- [x] Miljön `bocka-av`, bara för `main`, med `BOCKA_AV_NYCKEL` och `PROJEKT_TOKEN`, och
      variabeln `PROJEKT_NUMMER` (2026-12-22, #6)
- [x] `opentofu/setup-opentofu@*` bland organisationens tillåtna actions (2026-12-25, R13 punkt 1, #14)
- [x] `google-github-actions/auth@*` bland organisationens tillåtna actions (2026-12-28,
      R15 punkt 8, #16)
- [x] Miljöerna `test` och `prod`, bara för `main` och utan godkännande (2026-12-28,
      R15 punkt 6, #16)
- [x] Miljöhemligheterna `GCP_WIF_PROVIDER`, `GCP_CI_KONTO`, `GCP_PROJEKT` och
      `GCP_STATE_BUCKET` i `test` och `prod`, i stället för variabler med samma namn, så att GitHub maskerar värdena
      i den publika loggen (2026-12-28, R15 punkt 6, #85)
- [x] Miljöhemligheten `DELAD_ENHET` i `test`, id för testmiljöns delade enhet, som röktestet och
      jobbet läser (2026-12-29, R23 punkt 5 i spec 001 och R24 punkt 4 i spec 002, #17 och #70)
- [x] Miljöhemligheten `DELAD_ENHET` i `prod`, id för den delade enheten *Musiksortering*, som
      jobbet läser (2026-12-29, R24 punkt 4 och 10 i spec 002, #70)
- [x] Miljöhemligheten `LARMKANAL` i `test` och `prod`, mejlkanalens fullständiga namn, före mergen
      av PR C (2026-12-30, R24 punkt 11 och 13 i spec 002, #71). Kommandona står i avsnitt 4
- [x] Den nya loggen från `driftsatt.yml` kontrollerad, och därefter de fyra variablerna och
      loggarna från körningarna före #85 borttagna (2026-12-29, R15 punkt 6, #85)
- [x] Provet av det förbjudna för CI-driftsättningen: en annan gren än `main` nekas av villkoret i
      test-poolen och av GitHubs grenpolicy, och `sortering-ci` läser bara under `sortering/` i
      test-bucketen (2026-12-28, R15 punkt 10, #16)
- [x] CodeScene i PR:erna: under *Project configuration → Pull Request Integration* är
      "Enable pull request integration for this project" och "Configuration as code"
      påslagna, och kontrollen `CodeScene Code Health Review (main)` krävs i rulesetet `main`
      (2026-12-25, R12)

Ett rött röktest stoppar prod. Vid ett tillfälligt fel körs jobbet `Röktest i test` om, men bara i
den senaste körningen på `main`: en omkörning använder sin egen commit, och blir röktestet grönt
driftsätts prod med den. Är en äldre körning röd räcker det att den senaste är grön (R23 punkt 3).

## 4. Larm

- [x] Budgetlarm: 10 kr per månad för test och prod tillsammans, larm vid 50 % och 100 % till
  driftgruppen och faktureringsadministratörerna (R13 punkt 4–5, 2026-12-26)
- [x] Prenumeration på larm bekräftad: driftgruppen tog emot ett provmejl utifrån (2026-12-26)
- [x] Faktureringsadministratörerna tar emot larmet: kontot har en administratör, ägaren, som fick
  larmet från en tillfällig budget (2027-01-01, #56). Avsändaren är `CloudPlatform-noreply@google.com`
  med namnet *Google Cloud Billing Alerts*. Får kontot en ny administratör görs provet om.

Budgeten ändras i `infra/fakturering/` med OpenTofu. Värdena står i de lokala filerna
`fakturering.tfvars` och `fakturering.backend.hcl`, som skapas ur exempelfilerna och som git
ignorerar, liksom den sparade planen:

```fish
tofu -chdir=infra/fakturering init -backend-config=fakturering.backend.hcl
tofu -chdir=infra/fakturering plan -var-file=fakturering.tfvars -out=fakturering.tfplan
tofu -chdir=infra/fakturering apply fakturering.tfplan
rm infra/fakturering/fakturering.tfplan
```

Larmet när en körning misslyckas går till samma grupp (R19 punkt 4 i spec 002). Mejlkanalen i test
ligger i `infra/ci/`, och den i prod är budgetlarmets. Kanalens namn läggs in i miljöhemligheten
`LARMKANAL` utan att visas, efter `tofu apply` för `infra/ci/` i test. `tofu output` läser den miljö
som initierades sist, så kör raden för test innan `infra/ci/` initieras för prod:

```fish
tofu -chdir=infra/ci output -raw larmkanal | gh secret set LARMKANAL --env test
tofu -chdir=infra/fakturering init -backend-config=fakturering.backend.hcl
tofu -chdir=infra/fakturering show -json | jq -r '.values.root_module.resources[] | select(.address == "google_monitoring_notification_channel.larm") | .values.name' | gh secret set LARMKANAL --env prod
```

### Schemat i prod

Schemat startar jobbet var 10:e minut, utom mellan 03 och 07 svensk tid (R15 punkt 1 i spec 002).
`local.sorteringen_startad` i `infra/sortering/main.tf` är `true` från mergen av PR E2 (T104). Värdet styr
både `paused` och spärren `SORTERING` (R15 punkt 9 och 10).

**Stoppa sorteringen direkt**, med prod-projektets id i `GCP_PROJEKT`:

```fish
gcloud scheduler jobs pause sortering --location=europe-west1 --project=$GCP_PROJEKT
```

- Pausen hindrar bara nya schemalagda körningar. En körning som redan pågår går klart, högst 9 minuter.
- Pausen gäller bara till nästa driftsättning, alltså nästa merge till `main`, eftersom OpenTofu då
  sätter tillbaka värdet i koden. Ska sorteringen vara stoppad längre ändras
  `local.sorteringen_startad` till `false` i en PR, tillsammans med proven som låser värdet. Då är schemat pausat
  och `SORTERING` `begransad`.
- Schemat startas igen med samma kommando, med `resume` i stället för `pause`.

**Körningar för hand** behövs sällan, eftersom schemat tar filerna. En provkörning med `--prov` ändrar inget
och går att starta när som helst. Utan `--prov` är det en riktig körning av Osorterat, utan gräns för
antalet, tills tidsbudgeten på 8 minuter är slut (R15 punkt 3), och spärren stoppar den inte längre. Gör så
här med en riktig körning:

1. Pausa schemat med kommandot ovan.
2. Vänta tills en pågående körning är klar, och 2 minuter till. Nya mappar syns i Drives listning först
   efter ungefär en minut (R16 i spec 002). Startar du medan en annan körning pågår avstår den, med
   utfallet `upptagen` och kod 0, så den ser lyckad ut fast inget sorterades (R15 punkt 4).
3. Starta körningen och vänta tills den är klar.
4. Starta schemat igen, tidigast 2 minuter efter att körningen blev klar.

## 5. Drive

- [x] Den delade testenheten *Musiksortering testmiljö* med mapparna `Osorterat` och `Sorterat`
      (2026-12-27, R14 punkt 6, #15). `Manuell hantering` och `Dubbletter` skapas av jobbet när de
      saknas (R20 punkt 5 i spec 002), men ska finnas innan jobbet får sortera i en miljö (R16).
      Ägaren skapade dem i testenheten 2026-12-30
- [x] Den riktiga enheten flyttad från en delad mapp i ägarens Min enhet till den delade enheten
      *Musiksortering*, med innehållet i roten (2026-12-28, R14 punkt 5, T144, #15)
- [x] Jobbets tjänstekonto som *Innehållshanterare* i sin miljös delade enhet (2026-12-28,
      R14 punkt 5, #15)
- [x] CI-kontot `sortering-ci` i test som *Innehållshanterare* i *Musiksortering testmiljö*, för
      röktestet. Prods konto läggs aldrig till i en delad enhet (2026-12-29, R23 punkt 2, #17)
- [x] DJ-gruppen som *Innehållshanterare* i *Musiksortering*, och DJ:arna i
      gruppen (2026-12-28, R14 punkt 8, #15). DJ:arna byter synkens källa i #79
- [x] Provet av det förbjudna i testmiljön: test-kontot får skapa, ladda upp, flytta och lägga i
      papperskorgen men inte radera för gott, och ingen nyckel kan skapas (2026-12-28,
      R14 punkt 7, #15)
- [x] Provet av Drive-scopet inne i det driftsatta jobbet i test: en token från metadataservern når
      den delade testenheten (2026-12-29, R14 punkt 2, T163 i spec 002, #70)
- [x] README med texten i `docs/information-till-djs.md` i roten av den delade enheten
      *Musiksortering* (2026-12-28, R10 punkt 9)
- [x] Mapparna `Osorterat` och `Sorterat` i *Musiksortering*: provkörningen i prod hade avslutats med
      ett fel om någon av dem saknades (2026-12-30, `quickstart.md` avsnitt 3 i spec 002, #71)
- [x] `Manuell hantering` och `Dubbletter` i *Musiksortering*, bekräftat av ägaren före starten
      (2027-01-01, R16 och R20 punkt 5 i spec 002, T104)
- [x] En påminnelse till DJ:arna om att läsa README. Den andra DJ:n fick den 2026-12-29 (R10 punkt 9, #79)

## Logg

| Datum | Steg | Vem | Anteckning |
|-------|------|-----|------------|
| 2026-12-22 | specify-cli v1.5.1 installerat | ägaren | `uv tool install --force specify-cli --from git+https://github.com/github/spec-kit.git@v1.5.1`. Varje maskin som kör Spec Kit behöver samma version |
| 2026-12-22 | Projektboarden skapad och länkad till repot | Claude Code | `gh project create` med fälten Spec (text), Framdrift (text), Prioritet (P1–P5), och Status med Spec Kits steg |
| 2026-12-22 | Miljön `bocka-av` begränsad till grenen `main` | Claude Code | `deployment_branch_policy` med `custom_branch_policies` och grenpolicyn `main`. Innan dess fick alla grenar använda miljön |
| 2026-12-22 | Deploy-nyckeln *bocka-av* med skrivrätt, privata delen som `BOCKA_AV_NYCKEL` i miljön `bocka-av` | Claude Code | ed25519, skapad lokalt och raderad efter `gh secret set`. Rulesetet `main` låter deploy-nycklar gå förbi. Provad: avbockningen av #26 pushades till `main` |
| 2026-12-22 | `PROJEKT_TOKEN` i miljön `bocka-av` och repo-variabeln `PROJEKT_NUMMER` = 2 | ägaren, Claude Code | Fine-grained token med Zappiamo-AB som ägare och Projects läs och skriv. Går ut 2027-12-12: rotera innan dess (#5) |
| 2026-12-25 | CodeScenes PR-integration påslagen med grindarna som kod, och kontrollen `CodeScene Code Health Review (main)` krävd i rulesetet `main`, knuten till appen `codescene-access` | ägaren, Claude Code | Provat: en PR utan kod fick en grön kontroll (#47), ett påhittat brott mot de kritiska reglerna fick en röd kontroll (#45). Projektet i CodeScene ska ha "Configuration as code" valt, annars läses inte `.codescene/custom-quality-gates.json` (R12) |
| 2026-12-25 | Organisationens förvalda plats för loggar satt till `europe-north2` | ägaren, Claude Code | Ägaren gav sig själv Organization Administrator och Logs Configuration Writer på organisationen i konsolen. Därefter `gcloud logging settings update --organization=… --storage-location=europe-north2`, kontrollerat med `gcloud logging settings describe`. Gäller projekt som skapas efteråt (R13 punkt 3.1) |
| 2026-12-25 | Faktureringskonto i SEK öppnat | ägaren | I konsolen. Ägaren är faktureringsadministratör. Kontots id står inte i repot |
| 2026-12-25 | Projekten för test och prod skapade under organisationen och kopplade till faktureringskontot | Claude Code | `gcloud projects create … --organization=…` och `gcloud billing projects link`. `gcloud logging buckets list` visar `_Default` och `_Required` i `europe-north2` i båda (R13 punkt 3.2–3.3). Projektens id står bara i de lokala filerna under `infra/` |
| 2026-12-25 | State-bucketarna och API:erna | Claude Code | `gcloud storage buckets create … --location=europe-north2 --uniform-bucket-level-access --public-access-prevention` och `gcloud storage buckets update … --versioning`, kontrollerat med `describe`. `gcloud services enable` för `storage`, `billingbudgets`, `cloudbilling` och `monitoring`. `gcloud auth application-default set-quota-project` med prod-projektet (R13 punkt 3.4–3.5) |
| 2026-12-25 | `opentofu/setup-opentofu@*` tillagd bland Zappiamo-AB:s tillåtna actions | ägaren, Claude Code | Listan sätts på organisationsnivå och gäller alla repon. `gh api -X PUT orgs/Zappiamo-AB/actions/permissions/selected-actions` med de tidigare mönstren och det nya, kontrollerat med `gh api`. Organisationen kräver fortfarande SHA-låsning. Utan den stoppades CI-flödet med `startup_failure` i #49 |
| 2026-12-26 | Budgetlarmet skapat med OpenTofu | ägaren, Claude Code | Ägaren provade driftgruppens adress med ett mejl utifrån. Därefter `tofu init -backend-config=…`, `tofu plan -out=…` (2 att skapa) och `tofu apply` med den sparade planen. Kontrollerat med `gcloud billing budgets list --billing-project=…` (10 SEK, 0,5 och 1,0 av faktisk kostnad) och en tom `tofu plan`. Adressen och kontots id står bara i de lokala filerna under `infra/fakturering/` (R13 punkt 4–6) |
| 2026-12-27 | Policyn mot nycklar kontrollerad | Claude Code | `gcloud resource-manager org-policies list --organization=…` visar `iam.disableServiceAccountKeyCreation` och `iam.disableServiceAccountKeyUpload` med `enforced: True`, i den äldre varianten. Den effektiva policyn per projekt lästes inte, eftersom det kräver Organization Policy API i projektet. Provet i R14 punkt 7 visar att den håller (R14 punkt 3) |
| 2026-12-27 | Den delade testenheten *Musiksortering testmiljö* skapad | ägaren | I Drive, med mapparna `Osorterat` och `Sorterat`. Enhetens id står inte i repot (R14 punkt 6) |
| 2026-12-27 | Jobbets tjänstekonto skapat med OpenTofu i test och prod | ägaren, Claude Code | ADC:s kvotprojekt sattes tillbaka till prod-projektet efter ny inloggning. Första `tofu apply` slog på API:erna men stannade med 403, eftersom providern läser `google_project_service` genom Cloud Resource Manager API. `gcloud services enable cloudresourcemanager.googleapis.com` i båda projekten, `tofu untaint` för de två API-resurserna, ny plan (1 att skapa) och `tofu apply` med den sparade planen. Kontrollerat med `gcloud iam service-accounts list`, `gcloud iam service-accounts keys list --managed-by=user` (inga nycklar) och en tom `tofu plan` i båda miljöerna. `iamcredentials.googleapis.com` slogs på automatiskt med IAM-API:t (R14 punkt 1) |
| 2026-12-28 | Den riktiga enheten flyttad till den delade enheten *Musiksortering* | ägaren | Prod var en delad mapp i ägarens Min enhet. Ägaren, som ägde alla filer, skapade den delade enheten och flyttade innehållet till roten. Inställningen för migrering till delade enheter var redan påslagen. Den gamla mappen tas bort (T144, R14 punkt 5) |
| 2026-12-28 | Tjänstekontona tillagda som *Innehållshanterare* | ägaren | Test-kontot i *Musiksortering testmiljö* och prod-kontot i *Musiksortering*. Drive varnade för att adresserna ligger utanför organisationen, och ägaren bekräftade utan att ändra någon inställning (R14 punkt 5) |
| 2026-12-28 | DJ-gruppen skapad och tillagd i *Musiksortering* | ägaren | En egen grupp i Admin-konsolen, utan säkerhetsetikett och med externa medlemmar tillåtna. Först som Bidragsgivare, sedan ändrad till Innehållshanterare, eftersom Bidragsgivare bara ger läsrätt i Google Drive för datorn. Gruppens adress och DJ:arnas namn står inte i repot (R14 punkt 8) |
| 2026-12-28 | Provet av det förbjudna i testmiljön | ägaren, Claude Code | Ägaren fick Service Account Token Creator på bara test-kontot (slog igenom efter ungefär en minut). En token för kontot med Drive-scopet och 10 minuters livstid via `generateAccessToken`, ingen nyckel. Som kontot: bara *Musiksortering testmiljö* syns bland de delade enheterna; mappen `prov-T142`, uppladdning av två påhittade textfiler, flytt och papperskorg gav 200; radering för gott gav 404 och filerna fanns kvar i papperskorgen; tömning av papperskorgen gav 403 `insufficientFilePermissions`; filens `canDelete` och enhetens `canDeleteChildren` var `false`. `gcloud iam service-accounts keys create` gav `FAILED_PRECONDITION: Key creation is not allowed on this service account`, och kontot har inga användarnycklar. Rollen togs bort, och kontots IAM-policy är tom. Filerna ligger kvar i testenhetens papperskorg (R14 punkt 7) |
| 2026-12-28 | Identiteten för CI skapad med OpenTofu i test och prod | ägaren, Claude Code | Ny inloggning i gcloud och ADC, och ADC:s kvotprojekt satt tillbaka till prod-projektet. `tofu init -reconfigure -backend-config=…`, `tofu plan -out=…` (9 att skapa i varje miljö) och `tofu apply` med den sparade planen, först i test och sedan i prod. Kontrollerat med en tom `tofu plan -detailed-exitcode` i båda miljöerna, `gcloud iam workload-identity-pools providers describe` (`ACTIVE` i båda) och `gcloud iam service-accounts keys list --managed-by=user` (inga nycklar för `sortering-ci`). `iamcredentials.googleapis.com` var redan påslaget och togs under förvaltning. Repots och organisationens id och projektens nummer står bara i de lokala filerna under `infra/ci/` och i miljöernas variabler (R15 punkt 2–5, 7 och 9) |
| 2026-12-28 | `google-github-actions/auth@*` tillagd bland Zappiamo-AB:s tillåtna actions | ägaren, Claude Code | `gh api -X PUT orgs/Zappiamo-AB/actions/permissions/selected-actions` med de tidigare mönstren och det nya, kontrollerat med `gh api`. Arbetsflödet låser actionen till v3.1.0:s SHA (R15 punkt 8) |
| 2026-12-28 | Miljöerna `test` och `prod` skapade | ägaren, Claude Code | `gh api -X PUT repos/…/environments/<miljö>` med `custom_branch_policies` och grenpolicyn `main`, utan krav på godkännande. Variablerna satta med `gh variable set --env`. Kontrollerat med `gh variable list --env` och `gh api …/deployment-branch-policies` (R15 punkt 6) |
| 2026-12-28 | Villkoret `bara-sortering` på rollen för tillståndet | ägaren, Claude Code | Efter förgranskningen av #82: prods state-bucket har också budgetens tillstånd. `tofu plan` (1 att ersätta i varje miljö) och `tofu apply` med den sparade planen, först i test och sedan i prod. Kontrollerat med `gcloud storage buckets get-iam-policy` (en bindning för `sortering-ci`, `objectAdmin` med villkoret) och en tom `tofu plan -detailed-exitcode` i båda miljöerna (R15 punkt 7) |
| 2026-12-28 | CodeScenes kontroll i PR:erna fungerar igen | ägaren, Claude Code | Efter bytet till Community edition hoppades kontrollen över i #80. Ägaren lade musiksortering, dj-piggvar och projektmall i ett gemensamt CodeScene-projekt, som heter Zappiamo. I #82 kördes `CodeScene Code Health Review (main)` och blev grön. Repot nämner inte projektets namn (#81, R12) |
| 2026-12-28 | README i roten av *Musiksortering* | ägaren | Ett Google-dokument med texten i `docs/information-till-djs.md`. Påminnelsen till DJ:arna görs i #79 (R10 punkt 9) |
| 2026-12-28 | `driftsatt.yml` genom test och prod utan ändringar | Claude Code | Första körningen, efter mergen av #82: inloggning med OIDC, `tofu plan` (`No changes`) och `tofu apply` (0 tillagda, ändrade och borttagna) i test och sedan i prod. Den visar att `ref` finns i token när jobbet använder en miljö, och att villkoret på state-bucketen räcker för backenden. #82 ändrade filer i `infra/ci/`, men inte i `infra/sortering/`. Den tomma ändringen utan filer i `infra/` är mergen av PR:en med den här raden, och dess utfall skrivs i #16. Raden om den körningen läggs till här i PR:en för #17, och misslyckas den öppnas #16 igen (ägarens beslut 2026-12-28, R15 punkt 1 och 10) |
| 2026-12-28 | Provet av villkoret och grenpolicyn från en annan gren än `main` | ägaren, Claude Code | Ett tillfälligt arbetsflöde på en provgren, med två jobb. Utan miljö: GitHub gav en token med provgrenen som `ref` och utan `environment`, och test-poolen nekade den med 400 `unauthorized_client`, "The given credential is rejected by the attribute condition". Både grenen och miljön var fel, så provet visar att villkoret som helhet nekar; varje del för sig prövas i `tofu test`. Med `environment: test`: GitHub stoppade jobbet innan något steg kördes, "not allowed to deploy to test due to environment protection rules". Providerns namn låg i en tillfällig repo-hemlighet och är maskerat i loggen. Grenen, arbetsflödet och hemligheten är borttagna, kontrollerat med `git ls-remote` och `gh secret list` (R15 punkt 10) |
| 2026-12-28 | Provet av villkoret på state-bucketen i test | ägaren, Claude Code | Ägaren fick Service Account Token Creator på bara test-kontot `sortering-ci` (slog igenom efter ungefär en minut). Som kontot, med en kortlivad token och ingen nyckel: läsning av tillståndet under `sortering/` gav 200, och under `ci/` 403 `storage.objects.get`. Ägaren kunde läsa båda, så objektet under `ci/` finns. Rollen togs bort, och kontots IAM-policy är densamma som före provet, med bara `workloadIdentityUser` (R15 punkt 7 och 10) |
| 2026-12-28 | Miljöns identifierare som miljöhemligheter i `test` och `prod` | ägaren | Värdena kopierades från variablerna med `gh variable get` och `gh secret set --env`, utan att visas. Kontrollerat med `gh secret list --env`: fyra namn i varje miljö. Variablerna finns kvar tills en driftsättning med hemligheterna har gått igenom (R15 punkt 6, #85) |
| 2026-12-28 | Den tomma ändringen genom test och prod | Claude Code | Mergen av #86 (3eba535), som bara ändrar dokument, gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52401229268): `tofu plan` (`No changes`) och `tofu apply` (0 tillagda, ändrade och borttagna) i test och sedan i prod. Kedjan är därmed provad med en tom ändring före jobbet (constitution VI, R15 punkt 1 och 10, #16). Loggen är raderad, eftersom den visade miljöns identifierare (raden 2026-12-29), men körningens resultat finns kvar |
| 2026-12-29 | Maskeringen kontrollerad, och de gamla loggarna och variablerna borttagna | ägaren, Claude Code | Driftsättningen efter mergen av #88 gick genom test och prod utan ändringar. Ett skript jämförde loggen med de fyra värdena och projektets nummer för båda miljöerna, utan att skriva ut dem: 0 träffar. Efter ägarens ja raderades loggarna från de tre körningarna före #88 med `gh api -X DELETE …/actions/runs/<id>/logs` (GitHub svarar 404, körningarnas resultat finns kvar), och de fyra variablerna i `test` och `prod` med `gh variable delete --env`. Kontrollerat med `gh variable list --env` (tomt) och en omkörning av driftsättningen efter #87 utan variablerna: grön i test och prod, `No changes` och 0 träffar i loggen. Projektens id och state-bucketarnas namn finns i de lokala filerna under `infra/`, och providerns namn och kontots adress går att läsa i GCP (R15 punkt 6, #85) |
| 2026-12-29 | Medlemskapet och miljöhemligheten för röktestet | ägaren, Claude Code | Ägaren lade till test-projektets `sortering-ci` som Innehållshanterare i *Musiksortering testmiljö* och satte `DELAD_ENHET` med `gh secret set --env test`, utan att visa värdena. Kontrollerat med `gh secret list --env`: namnet finns i `test` och inte i `prod`. Medlemskapet och id:t är inte kontrollerade för sig, utan prövas av röktestets första körning efter mergen av #92. Utfallet skrivs i #17 (T161, R23 punkt 2, 5 och 9) |
| 2026-12-29 | Röktestets första körning | Claude Code | Mergen av #92 (59b270a) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52486003906): `No changes` i test, röktestet godkänt (filen låg i `Osorterat`, MD5 stämde och den lades i papperskorgen) och `No changes` i prod. En token med Drive-scopet går alltså att hämta genom den federerade identiteten, och medlemskapet och `DELAD_ENHET` stämmer. Loggen genomsöktes efter projektens id och nummer, state-bucketarnas namn och text som ser ut som id i Drive: 0 träffar (T067, R23 punkt 9, #17) |
| 2026-12-29 | Registret, API:erna och CI:s roller för jobbet i test och prod | Claude Code, efter ägarens ja | `tofu apply` för `infra/ci/` från grenen för #93 (7d5ebe9), först i test och sedan i prod. Planerna visade 7 nya resurser i test och 6 i prod, och inga andra ändringar. Skillnaden är `logging.viewer`, som bara finns i test. En ny plan efteråt visade `No changes` i båda. Kontrollerat med `gcloud artifacts repositories describe`: de 5 senaste versionerna och versionen med taggen `aktuell` behålls, övriga raderas efter 7 dagar, och skanningen är avstängd (T165, R24 punkt 10, #70) |
| 2026-12-29 | Miljöhemligheten `DELAD_ENHET` i `prod` | ägaren | Satt med `gh secret set --env prod`, utan att visa värdet. Kontrollerat med `gh secret list --env prod`: namnet finns. Värdet är inte kontrollerat, eftersom jobbet inte rör Drive än. Det prövas när jobbet läser den delade enheten i fas 2 (T165, R24 punkt 10, #70) |
| 2026-12-29 | Jobbets första driftsättning i test och prod | Claude Code | Mergen av #93 (b191607) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52507803705) vid första försöket: containern byggd, uppladdad och 1 resurs skapad (jobbet) i test, röktestet godkänt (filen i `Osorterat`, MD5 stämde, jobbets körning lyckad och driftposterna för start och slut lästa, 43 sekunder för hela jobbet *Röktest i test*) och samma sak skapad i prod. Jobbet har samma digest i båda miljöerna, och versionen har taggen `aktuell` i båda registren. Loggen genomsöktes efter projektens id och nummer, state-bucketarnas namn och text som ser ut som id i Drive: 0 träffar (T065, R24, #70) |
| 2026-12-29 | Provet av Drive-scopet inne i jobbet i test | Claude Code, efter ägarens ja | `gcloud run jobs execute sortering --wait` med `--update-env-vars`, som bara gäller den körningen: `NODE_OPTIONS=--import=data:…` lät Node köra ett provskript före `jobb.ts`. Skriptet hämtade en token från metadataservern på tre sätt: utan parametrar, med `scopes` för Drive och med `scopes` och `enforce_scopes=true`. Alla tre gav 200, hade scopet för Drive enligt Googles `tokeninfo` och kunde läsa mapparna i roten av *Musiksortering testmiljö*. Inget skrevs i Drive. Jobbet avslutades med kod 0. Efteråt var jobbets definition densamma som före provet, utan `NODE_OPTIONS`, och körningens logg hade varken token, projektets id eller enhetens id. Skriptet finns kvar i körningens historik i Cloud Run och har inga hemligheter (T163, R14 punkt 2, #70) |
| 2026-12-29 | Jobbets första körning i prod | Claude Code, efter ägarens ja | `gcloud run jobs execute sortering --wait`, utan tillägg: slutkod 0, och driftposterna för start och slut lästa ur Cloud Logging. Jobbets definition är oförändrad, och jobbet rör inte Drive än (T163, R24 punkt 9, #70) |
| 2026-12-29 | Proven i testmiljön före fas 2 | Claude Code, efter ägarens ja | Jobbet i test kördes två gånger med `gcloud run jobs execute sortering --wait`. Den första hade ett provskript i `NODE_OPTIONS` som bara gällde den körningen, som i T163: skriptet skapade mappen `prov-T096` med två påhittade filer i *Musiksortering testmiljö*, provade flytt, märkning, tider och byteintervall och lade mappen i papperskorgen. Utfallen står i R16. Den andra hade ett okänt argument och avslutades med kod 1, för etiketten `result` (R19). Efteråt fanns varken `NODE_OPTIONS` eller argumentet i jobbets definition, och loggen hade inga id (T096, #71) |
| 2026-12-29 | Provet av ändringsdatumet i testmiljön | Claude Code | Samma sätt som i raden ovan, med mappen `prov-T096-datum` och en påhittad fil med ändringsdatum 2014. Flytten behöll datumet. Tre körningar som bara läste testenheten gjordes också, för att hitta ägarens provfil. Provmappen ligger i papperskorgen (T096, R16, #71) |
| 2026-12-30 | Provet av läsrätten `drive.readonly` i testmiljön | Claude Code | Jobbet i test kördes en gång med ett skript i `NODE_OPTIONS` som bara gällde den körningen och bara läste. Listningen svarade 200. Ingen fil fanns att läsa byte ur. Efteråt fanns `NODE_OPTIONS` inte i jobbets definition (T090, R16, #71) |
| 2026-12-30 | Provkörningen driftsatt och provad i testmiljön | Claude Code, efter ägarens ja till mergen | Mergen av #98 (d7b2824) driftsattes i test och prod med grönt röktest. En påhittad låt laddades upp i Osorterat i testenheten. Den första provkörningen såg den inte, eftersom listningen dröjde (R16). Den andra visade rätt plats och ändrade inget. Låten ligger i papperskorgen, och jobbets definition är oförändrad (T079, #71) |
| 2026-12-30 | Den första provkörningen i prod | ägaren | `gcloud run jobs execute sortering --args=--prov --wait`, 8 minuter och 9 sekunder, utfall `klar`. 104 av 721 filer hanns med, och 102 av dem hade en okänd genre. Ägaren läste sammanställningen och delade bara antalen per skäl. Claude Code läste bara körningens tider och status. Inget ändrades i Drive (US4 s1, #71) |
| 2026-12-30 | Mätningen av farten mot Drive i testmiljön | Claude Code, efter ägarens ja | Jobbet i test kördes en gång med ett skript i `NODE_OPTIONS` som bara gällde den körningen. Skriptet laddade upp en påhittad fil på 8 MB, läste byteintervall ur den och lade den i papperskorgen. Ett anrop tog ungefär 1 sekund för 64 KiB, 512 KiB och 2 MiB. 48 anrop tog 12,1 sekunder med 4 samtidigt, 6,1 med 8 och 3,1 med 16, utan fel. Efteråt fanns `NODE_OPTIONS` inte i jobbets definition (R15 punkt 3, T167, #71) |
| 2026-12-30 | Den andra provkörningen i prod | ägaren | Efter mergen av #99 (2764a6d), sedan det hade kontrollerats att jobbet i test och prod kör versionen med taggen `aktuell`. `--prov`, 146 sekunder, utfall `klar`. 721 filer: 680 flyttas och 41 går till `Manuell hantering` (31 okänd genre, 5 krockar, 4 utan genre och 1 utan artist). 0 väntar och 0 är kvar. Ägaren delade bara antalen. Inget ändrades i Drive (US4 s1, #71) |
| 2026-12-30 | Rollerna, API:erna, mejlkanalen, schemats konto och revisionsloggen i test och prod | ägaren, Claude Code | Ägaren körde `tofu plan` och `tofu apply` för `infra/ci/` från grenen för #101, först i test (4 nya resurser) och sedan i prod (9 nya), utan ändringar eller borttagningar. Före det krävdes en ny inloggning med `gcloud auth application-default login`. Claude Code läste efteråt, utan att visa id:n: CI har exakt de beslutade rollerna i båda miljöerna, `sortering-jobb` har `run.viewer` på jobbet, `sortering-schema` har bara `run.invoker` på jobbet och ingen roll på projektet, bucketen `revision` sparar i 396 dagar och är inte låst, sinken är påslagen, och inget schema finns än (T100, R24 punkt 11 och 13, #71) |
| 2026-12-30 | Miljöhemligheten `LARMKANAL` i `test` och `prod` | ägaren | Satt med `gh secret set --env`, utan att visa värdena: i test ur `tofu output` för `infra/ci/` och i prod ur tillståndet för `infra/fakturering/`. Kontrollerat med `gh secret list --env` att namnet finns i båda. Värdena prövas av driftsättningen efter mergen av #101 (T101, R24 punkt 13, #71) |
| 2026-12-30 | Schemat och larmet driftsatta i test och prod | ägaren, Claude Code | Mergen av #101 (4969075) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52717858401), grön i test och prod med grönt röktest. Larmpolicyn finns i båda miljöerna, och CI behövde ingen roll för att läsa mejlkanalen (R24 punkt 13). Schemat i prod är `PAUSED` och har aldrig startat. Jobbet kör versionen med taggen `aktuell`, och loggen har inga identifierare. Larmets mejl prövas i T102 (T100, T101, #71) |
| 2026-12-30 | Larmet provat i testmiljön | ägaren, Claude Code | Jobbet i test kördes två gånger med `--prov` och ett påhittat id för den delade enheten, som bara gällde de körningarna. Drive svarade 404 på `files.list`, och jobbet avslutades med kod 1 och en sammanställning med utfallet `avbruten`. Den första körningen misslyckades 10:26:39, och ägaren fick mejlet 10:30. Den andra misslyckades 10:33:09, medan larmet var öppet, och gav inget nytt mejl. Inget ändrades i Drive, och jobbets definition är oförändrad. Att larmet stängs och därefter ger ett nytt mejl är inte provat än (T102, R19 punkt 4, #71) |
| 2026-12-30 | Spärren mot sortering driftsatt och provad i prod | ägaren, Claude Code | Mergen av #105 (62cd865) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52725936565), grön i test och prod med grönt röktest. `SORTERING` är `pa` i test och `av` i prod, schemat i prod är `PAUSED` och har aldrig startat, och jobbet i båda miljöerna kör versionen med taggen `aktuell`. Loggen genomsöktes efter projektens id och nummer och state-bucketarnas namn: 0 träffar. Därefter kördes jobbet i prod en gång utan `--prov`, efter ägarens ja: det stannade efter 5 sekunder med slutkod 1. Claude Code läste bara körningens tid och status, och ägaren läste felposten, som säger att sorteringen är avstängd i miljön. Körningen misslyckades 11:02:30, och ägaren fick larmmejlet från prod 11:06, så larmet är provat också där (T177, T102, R15 punkt 10, #71) |
| 2026-12-30 | Larmet stängs och larmar igen, provat i testmiljön | ägaren, Claude Code | En tredje körning i test misslyckades 11:30:27, 57 minuter efter det förra felet 10:33:09, och ägaren fick ett nytt mejl 11:34. Larmet hade alltså stängts däremellan. Mejlet innehåller projektets id, så det klistras aldrig in i repot, en issue eller en PR (T102, R19 punkt 4, #71) |
| 2026-12-30 | Provet av förhämtade id för mappar i testmiljön | Claude Code, efter ägarens ja | Jobbet i test kördes en gång med ett skript i `NODE_OPTIONS` som bara gällde den körningen. Skriptet skapade den påhittade mappen `prov-T089` med en undermapp, båda två gånger med samma id, och lade den i papperskorgen. Utfallet står i R16. Jobbet avslutades med kod 0, och efteråt fanns `NODE_OPTIONS` inte i jobbets definition (T185, R16 punkt 6, #71) |
| 2026-12-30 | Körningen driftsatt och provad i testmiljön | ägaren, Claude Code | Ägaren skapade `Manuell hantering` och `Dubbletter` i testenheten före mergen. Mergen av #110 (56dc7b3) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52746304597), grön i test och prod. Röktestet sorterade sin fil först i den tredje och sista körningen, 80 sekunder efter den första, eftersom Drives listning dröjde (T193). I prod är `SORTERING` `av` och schemat `PAUSED`, och ingen körning har startat efter mergen. I test lades sju påhittade filer i Osorterat: okänd genre, saknad artist, två som krockar, en bild, ett Google-dokument och en låt i en undermapp. Två hamnade i Sorterat, och fem i `Manuell hantering` med rätt skäl. Ändringsdatumen var oförändrade och undermappen låg kvar. De sju flyttarna tog 36 sekunder. Två körningar som startade samtidigt avstod båda, med utfallet `upptagen` och kod 0 (R15 punkt 4). En omkörning flyttade inget. Ägaren körde `make sammanstallning MILJO=test`. Provfilerna ligger i papperskorgen, och de tomma artistmapparna ligger kvar (T089, T094, T095, #71) |
| 2026-12-30 | Röktestets väntan driftsatt, och Drives listning mätt i testmiljön | ägaren, Claude Code | Mergen av #113 (ee7873e) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/52754764739), grön i test och prod, och röktestets första körning hittade filen. `SORTERING` är `av` och schemat `PAUSED` i prod. Därefter kördes jobbet i test en gång med ett skript i `NODE_OPTIONS` som bara gällde den körningen. Det skapade och flyttade fyra filer och fyra mappar i mappen `prov-T191`, som ligger i papperskorgen. Utfallet står i R16. Jobbet avslutades med kod 0, och efteråt fanns `NODE_OPTIONS` inte i jobbets definition (T191, T193, #71, #109) |
| 2026-12-30 | Den begränsade körningen provad i testmiljön | Claude Code | Efter mergen av #114 kördes jobbet i test med `--prov --hogst=2` (13:30:46–13:30:54 UTC) och sedan med `--hogst=2` (13:30:58–13:31:16 UTC). Båda lyckades (FR-022a, #109) |
| 2026-12-30 | Den första begränsade körningen i prod | ägaren | `--hogst=20`, 13:36:44–13:39:16 UTC. 20 låtar lades i Sorterat och 1 i `Manuell hantering`. Resten låg kvar i Osorterat. Rekordbox nekade 2 av dem för att sökvägen var för lång, vilket gav FR-008b (#109, #116) |
| 2026-12-30 | Påminnelsen om README till DJ:arna | ägaren | Båda DJ:arna har fått den, den andra 2026-12-29. Raden sa tidigare att den andra skulle få den senare, och rättades av ägaren 2027-01-01 (R10 punkt 9, #79) |
| 2026-12-30 | Demo med två DJ:er | ägaren | Planen för demon var #20. De kommande demona är T117, T136 och T137 i spec 002 (constitution I, #20) |
| 2026-12-31 | Låtarna från den första begränsade körningen tillbaka i Osorterat | ägaren | Ägaren flyttade tillbaka alla för hand, så att de sorteras om i den nya strukturen utan artistmappar (T201–T203, `spec.md` i spec 002, *Clarifications*) |
| 2026-12-31 | Den första begränsade körningen med den nya strukturen i prod | ägaren | Mergarna av #123 (808aaf0) och #124 (1005ca4) driftsattes i test och prod med grönt röktest. Provkörningen `--prov --hogst=20` (10:10:55–10:11:15 UTC) och sedan `--hogst=20` (10:13:43–10:15:45 UTC) lyckades. 20 låtar lades i Sorterat och 0 i `Manuell hantering`. Ägaren importerade dem i Rekordbox utan fel (T201–T204, FR-008b) |
| 2026-12-31 | Hela Osorterat sorterat i prod | ägaren | Provkörningen `--prov` (10:46:33–10:48:47 UTC) gick igenom 701 låtar: 690 till Sorterat och 11 till `Manuell hantering`. Sedan 12 körningar med `--hogst=100` i följd (11:14:04–12:25:17 UTC), alla med utfallet `klar`. De sju första lade 691 låtar i Sorterat och 11 i `Manuell hantering`, och de fem sista hade inget att göra. Ägaren rättade en av de 11 och lade tillbaka den under den tredje, så den räknas två gånger: 711 av 721 låtar ligger i Sorterat. Ägaren tog bort en dubblett bland krockarna. Skälen till `Manuell hantering`: 5 krockar, 3 utan titel, 1 utan artist, 1 utan genre (två ID3-taggar, #125) och 1 med okänd genre. En full körning tog ungefär 6 minuter (T201–T204) |
| 2026-12-31 | De rättade låtarna sorterade i prod | ägaren | Mergen av #126 (fbfe77c) driftsattes i test och prod med grönt röktest. Ägaren rättade låtar i `Manuell hantering` och lade tillbaka dem i Osorterat. Provkörningen `--prov --hogst=100` (13:41:45–13:42:01 UTC) och sedan `--hogst=100` (13:44:03–13:44:38 UTC) lyckades: 5 låtar till Sorterat och 1 krock till `Manuell hantering`. Låten med två ID3-taggar (#125) sorterades. Sammanlagt ligger 716 av 721 låtar i Sorterat. 1 dubblett är borttagen, och 4 krockar avgör ägaren för hand (T205, T206) |
| 2027-01-01 | Tiderna från Google Drive för datorn, körtiden och antalet filer per körning mätta i testmiljön | ägaren, Claude Code, efter ägarens ja | Ägaren drog en påhittad fil från 2014 till Osorterat i testenheten, och Claude Code kopierade dit två till. Claude Code laddade upp 250 påhittade låtar med ett skript i `NODE_OPTIONS` som bara gällde den körningen och körde sedan jobbet en gång över hela tidsbudgeten (169 sorterade, 84 kvar), tre gånger med `--hogst` 1, 3 och 5 och tre gånger utan nya filer. Körningarnas tider i prod lästes, men inga loggar. Alla 253 provfiler ligger i papperskorgen, och mapparna ligger kvar. Efteråt fanns varken `NODE_OPTIONS` eller argument i jobbets definition. Utfallen står i R15 och R16 (T103, T135, T166, #71) |
| 2027-01-01 | README i den delade enheten *Musiksortering* uppdaterad | ägaren | Med texten i `docs/information-till-djs.md` från grenen för #131: rådet att rätta taggarna och välja genremapp först, och menyvalet *Gör tillgänglig offline* (T098, T166, R10 punkt 9, #71) |
| 2027-01-01 | Schemat startat i prod | ägaren, Claude Code, efter ägarens ja | Ägaren uppdaterade README i den delade enheten före mergen. Mergen av #132 (5f318ab, 14:33 UTC) gick genom [`driftsatt.yml`](https://github.com/Zappiamo-AB/musiksortering/actions/runs/53152430547) med grönt röktest, och prod var klar 14:37 UTC. Tre av ägarens egna låtar låg redan i Osorterat. 14:40 UTC, vid den första schemalagda tiden, var Osorterat tom: 2 låtar låg i Sorterat och 1 i `Manuell hantering`, eftersom dess genre saknar regel. Det kontrollerades i Drive, inte i körningens logg. Steg 4 gjordes alltså med låtar som redan låg där, inte med en ny påhittad fil, så tiden från en ny fil till Sorterat (SC-001) är inte mätt i prod (T104, `quickstart.md` avsnitt 3 steg 4, SC-001, #71) |
| 2027-01-01 | DJ:arna informerade om schemat | ägaren | Via chatt. Det är information och ersätter inte demon av US1, så T117 är fortfarande öppen (constitution I, #71, #137) |
| 2027-01-01 | Provet av märkta mappar i testmiljön | Claude Code, efter ägarens ja | Jobbet i test kördes en gång med ett skript i `NODE_OPTIONS` som bara gällde den körningen. Skriptet skapade den påhittade mappen `prov-R26` med två undermappar, märkte och döpte om dem och lade allt i papperskorgen. Utfallet står i R26. Jobbet avslutades med kod 0, och efteråt fanns `NODE_OPTIONS` inte i jobbets definition (T217, #134) |
| 2027-01-01 | Nya genrer ur signerade genretaggar driftsatta, och provade i testmiljön | Claude Code, efter ägarens ja | Mergen av #138 (632bb69) driftsattes i test och prod med grönt röktest. Två påhittade låtar med samma nya genretagg, en osignerad och en yngre signerad, laddades upp i Osorterat i testenheten. Provkörningen visade att den signerade skulle skapa genren `Provgenre/Orkester` och att båda skulle hamna där. Körningen gjorde samma sak: mappen `Orkester` var märkt och `Provgenre` omärkt. Låtarna och mapparna ligger i papperskorgen, och jobbets definition är oförändrad (T224, FR-016a, #134) |
| 2027-01-01 | Den första nya genren skapad i prod | ägaren, Claude Code | Mergen av #144 (6c3e509) driftsattes i test och prod med grönt röktest. Ägarens väntande låt, med taggen `1 HOUSE SYMFONIORKESTER`, flyttades först till Osorterat utan signatur och gick tillbaka till `Manuell hantering` (`okänd genre`, körningen 21:30 UTC). Ägaren signerade den med genreredigeraren, och körningen 21:40 UTC skapade genren `House/Symfoniorkester` och flyttade låten dit. Loggen och filen är lästa efteråt: signaturen finns kvar. Att verktyget inte varnade före flytten är #145 (T229, FR-016a, FR-016b, #134) |
| 2027-01-01 | Budgetlarmet till faktureringsadministratörerna provat | ägaren, Claude Code, efter ägarens ja | Rollerna lästes med `gcloud billing accounts get-iam-policy`: ägaren är ensam administratör och ingen har rollen Billing Account User. En tillfällig budget på 1 kr med larm vid 1 % skapades med `gcloud billing budgets create`, för test och prod, från 2026-12-01, med kostnaden före krediter och utan mejlkanal, så att mejlet bara kunde komma genom rollen. Larmet *1% of budget reached* låg i ägarens inkorg efter cirka två minuter. Budgeten togs bort efteråt, och den riktiga är oförändrad. Dess egna gränser på 50 % och 100 % har inte utlösts i provet (R13 punkt 5, #56) |
