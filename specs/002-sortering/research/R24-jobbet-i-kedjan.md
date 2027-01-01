# R24. Jobbet, registret och containern i driftsättningskedjan (2026-12-29)

Del av [research för 002-sortering](../research.md). Uppgifterna T061, T064, T065, T164 och T165,
issue #70. Constitution VI och VII, R15 och R23 i 001-arbetssatt, och R15 och R22 i den här specen.

**Bakgrund**: Kedjan finns (#16) och röktestet provar Drive (#17), men inget jobb är driftsatt.
R15 punkt 7 i 001-arbetssatt lämnade rollerna för jobbet och registret till T064. Jobbet kräver en
container när det skapas, och containern kräver ett register.

**Beslut** (ägarens beslut 2026-12-29):

1. **Registret** ligger i rotmodulen `infra/ci/`, ett per projekt, och inte i `infra/sortering/`.
   Det heter `sortering`, har formatet Docker och ligger i `europe-north2`. Ägaren skapar det före
   mergen, så att CI har någonstans att lägga containern första gången, och rollen för CI kan ges på
   bara registret. Modulen slår också på `run.googleapis.com` och `artifactregistry.googleapis.com`,
   utan att stänga av dem vid `tofu destroy`, eftersom CI inte får slå på API:er.
2. **Rollerna** för `sortering-ci`, utöver dem i R15 punkt 7 i 001-arbetssatt, i `infra/ci/`:

   | Roll | Ges på | Miljö | Varför |
   |------|--------|-------|--------|
   | `roles/run.developer` | projektet | test och prod | Skapa, ändra och starta jobbet och läsa körningen |
   | `roles/artifactregistry.writer` | registret | test och prod | Lägga in och läsa containern, inte radera |
   | `roles/iam.serviceAccountUser` | kontot `sortering-jobb` | test och prod | Låta jobbet köra som kontot |
   | `roles/logging.viewer` | projektet | bara test | Röktestet läser driftposterna |

3. **Jobbet** heter `sortering` och ligger i `infra/sortering/`, med resurserna och tidsgränsen i R15
   punkt 2 och 3 och kontot `sortering-jobb`. `deletion_protection` är på, eftersom
   `roles/run.developer` också får radera jobb. CI skapar jobbet, aldrig ägaren lokalt: Cloud Run
   sparar adressen till den som skapade och senast ändrade jobbet, och `tofu plan` kan skriva ut den i
   den publika loggen.
4. **Miljövärdena** (`contracts/konfiguration.md`, *Miljövariabler på jobbet*) kommer i CI från
   miljöhemligheter. Regionen är ingen identifierare och står i koden. `DELAD_ENHET` finns därför
   också i `prod`, med id för *Musiksortering*. GitHub ger en tom sträng för en hemlighet som
   saknas, så ett tomt värde underkänns av variabelns kontroll och stoppar `tofu plan`.
5. **Containern byggs en gång** per körning, i ett eget jobb `bygg` utan miljö och utan
   `id-token: write`, och samma container läggs i registret i test och, efter ett grönt röktest,
   i prod. Installationen av paketen i bygget kan alltså inte begära en token. Containern förs
   mellan jobben som en artefakt. Den har bara det som redan är publikt i repot och de låsta paketen.
6. **Taggen är en kontrollsumma av innehållet**: `Dockerfile` (med basbildens digest),
   `package.json`, `package-lock.json` och `src/`, och `config/sortering/` från T084. Allt som
   `Dockerfile` kopierar ska ingå, och ett prov visar det. Finns taggen i miljöns register laddas
   inget upp, och den befintliga containern används. OpenTofu får containern med dess digest, så
   en merge som inte ändrar innehållet ger `No changes`.
7. **Gallringen** i registret: de 5 senaste versionerna behålls, och övriga raderas när de är
   äldre än 7 dagar. Versionen som driftsätts får också taggen `aktuell`, och den versionen behålls
   alltid. Annars kan en återställning till en äldre version peka jobbet på en container som sedan
   raderas (ägarens beslut 2026-12-29, efter agentgranskningen av #93). Taggen flyttas före
   `tofu plan`, utan att containern får en ny digest, och misslyckas det stannar jobbet.
   Registrets egen tjänst raderar, så CI behöver ingen roll för det.
   Sårbarhetsskanningen är uttryckligen avstängd på registret, eftersom den kostar extra när dess
   API är påslaget.
8. **Röktestet** (steg 2 i R23 punkt 1) laddar upp filen, startar jobbet med `jobs.run`, väntar på
   just den körningen, läser driftposterna för den ur Cloud Logging och lägger filen i
   papperskorgen. Det väntar högst 60 sekunder på körningen och högst 20 sekunder på posterna,
   inom de 120 sekunderna i R23 punkt 8. Testets egen gräns är 110 sekunder, och väntan på körningen
   och posterna avbryts senast 90 sekunder efter testets start, så att filen hinner läggas i
   papperskorgen också när jobbet är långsamt. Anropen till Cloud Run och Cloud Logging får en egen
   token med scopet `cloud-platform` och 10 minuters livstid. Drive-token har fortfarande bara
   scopet för Drive. Bara steget `make rok` får dem. Beviset får jobbets utfall och om driftposterna
   fanns, utan körningens namn eller andra id (R23 punkt 7).
9. **Prod** har inget schema och inget röktest. Att jobbet avslutas med kod 0 där visas med en
   manuell körning efter mergen och efter ägarens ja, loggad i PR:en för T163. Utfört 2026-12-29
   med slutkod 0 (`docs/drift.md`).
10. **Ordningen** före mergen, efter ägarens ja: ägaren kör `infra/ci/` i test och sedan prod, och
    lägger in `DELAD_ENHET` i `prod` (T165).

**Kostnad** (10 kr per månad, constitution VII): väntat 0 kr. Lagringen är gratis upp till
0,5 GiB per faktureringskonto. Basbilden är 77,5 MiB komprimerad och delas mellan versionerna i ett
register. I värsta fall har alla 5 versionerna olika basbilder i båda registren, ungefär 0,8 GiB,
och det kostar runt 0,30 kr. Röktestet debiteras minst en minut per merge, 60 vCPU-sekunder av
gratisnivåns 240 000 (R15).

**Tillägg för fas 2** (ägarens beslut 2026-12-29):

11. **Ägaren kör `infra/ci/`** en gång till före mergen av PR C, först i test och sedan i prod:

    | Vad | Miljö | Varför |
    |-----|-------|--------|
    | `roles/run.viewer` på jobbet för `sortering-jobb` | test och prod | R15 punkt 4 |
    | `roles/monitoring.alertPolicyEditor` på projektet för `sortering-ci` | test och prod | Larmpolicyn i `infra/sortering/` |
    | `monitoring.googleapis.com` och en mejlkanal till driftgruppen | test | R19 punkt 4 |
    | `cloudscheduler.googleapis.com` och `roles/cloudscheduler.admin` på projektet för `sortering-ci` | prod | Schemat i `infra/sortering/` |
    | Kontot `sortering-schema` med `roles/run.invoker` på jobbet, och `roles/iam.serviceAccountUser` på kontot för `sortering-ci` | prod | R15 punkt 7 |
    | Revisionsbucketen och sinken | prod | Annars behöver CI `roles/logging.configWriter`, som också får radera bucketen med revisionsloggen |

    Mejlkanalens namn blir miljöhemligheten `LARMKANAL` i `test` och `prod`. `infra/sortering/` får
    en variabel för miljön, eftersom schemat bara finns i prod.
12. **Röktestet och väntetiden** (T082): filen laddas upp med `createdTime` och `modifiedTime` 10
    minuter bakåt i tiden, så att jobbet tar den direkt. Väntetiden prövas av
    acceptanstestet us1_s7. Titeln är unik för varje körning, så att en fil som blev kvar inte ger en krock. Revisionsraden har filens id, så beviset anger
    bara om raden fanns och stämde (R23 punkt 7 i 001-arbetssatt).
    En ny fil kan saknas i Drives listning i någon minut (R16). Ligger filen kvar i Osorterat efter en
    lyckad körning startar röktestet därför jobbet igen, och `make rok` får ta 300 sekunder i stället
    för 120 (ägarens beslut 2026-12-30). Väntan per körning och på posterna i punkt 8 är oförändrad.
    Detaljerna (ägarens beslut 2026-12-30):

    | Vad | Värde |
    |-----|-------|
    | Artisten och genren | Samma påhittade artist varje gång. Genretaggen är `1 HOUSE ELECTRO`, som har en regel i `genrer.json`, och platsen är `Sorterat/House/Electro` (ändrat 2026-12-31) |
    | Kontrollerna | Filens plats i Sorterat, MD5, ändringsdatumet och revisionsraden med `klar` |
    | Väntan före den första körningen | 60 sekunder efter uppladdningen, inom samma 270 sekunder (T193, ägarens beslut 2026-12-30). Efter mergen av #110 såg de två första körningarna inte filen, och röktestet klarade sig först på den tredje |
    | Antal körningar | Högst 3, med 30 sekunder emellan. En ny startas bara när körningen lyckades, filen ligger kvar i Osorterat och minst 80 sekunder återstår av väntan |
    | En misslyckad körning | Röktestet blir rött direkt |
    | Posterna | Läses för den sista körningen |
    | All väntan | Avbryts senast 270 sekunder efter starten, i stället för 90 |
    | Testets egen gräns | 290 sekunder, i stället för 110 |
13. **Utförandet av punkt 11** (ägarens beslut 2026-12-30):

    | Resurs i OpenTofu | Rotmodul | Miljö | Innehåll |
    |-------------------|----------|-------|----------|
    | `google_cloud_run_v2_job_iam_member.jobbets_lasratt` | `infra/ci/` | test och prod | `roles/run.viewer` på jobbet `sortering` för `sortering-jobb` |
    | `google_monitoring_notification_channel.larm` | `infra/ci/` | test | Mejlkanal till variabeln `larmadress`, som är känslig och får vara tom bara i prod |
    | utdata `larmkanal`, känslig | `infra/ci/` | test | Kanalens fullständiga namn. `null` i prod, där kanalen ligger i `infra/fakturering/` |
    | `google_service_account.schema` | `infra/ci/` | prod | Kontot `sortering-schema` |
    | `google_cloud_run_v2_job_iam_member.schemats_start` | `infra/ci/` | prod | `roles/run.invoker` på jobbet `sortering` för `sortering-schema` |
    | `google_service_account_iam_member.schemats_konto` | `infra/ci/` | prod | `roles/iam.serviceAccountUser` på `sortering-schema` för `sortering-ci` |
    | `google_logging_project_bucket_config.revision` | `infra/ci/` | prod | Bucketen `revision` i `europe-north2`, 396 dagar, inte låst |
    | `google_logging_project_sink.revision` | `infra/ci/` | prod | Sinken `revision` till bucketen, med filtret `jsonPayload.logg="revision"` |
    | `google_cloud_scheduler_job.sortering` | `infra/sortering/` | prod | Schemat `sortering` i `europe-west1`, pausat tills T104, utan omförsök. `POST` till jobbets `:run` med `oauth_token` för `sortering-schema` |
    | `google_monitoring_alert_policy.korningen` | `infra/sortering/` | test och prod | Larmet i R19 punkt 4, till variabeln `larmkanal` |

    De som bara finns i en miljö har `count`. API:erna och rollerna på projektet läggs i de listor som
    finns (`local.api` och `local.projektroller`). `infra/sortering/` får variablerna `miljo` (`test`
    eller `prod`) och `larmkanal` (känslig, underkänns när den är tom, som i punkt 4).
    `driftsatt.yml` ger `miljo` som text och `larmkanal` ur miljöhemligheten `LARMKANAL`.

    CI får ingen roll för att läsa mejlkanalen, eftersom den då kan läsa gruppadressen. Googles
    dokumentation säger inte om rollen behövs. Behövs den stannar driftsättningen i test, före prod,
    och ägaren lägger till `roles/monitoring.notificationChannelViewer`.
    **Kontrollerat 2026-12-30**: rollen behövs inte. Driftsättningen efter mergen av #101 (4969075)
    skapade larmpolicyn i test och prod utan den.

Underlag, kontrollerat 2026-12-30:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Schemats region | Nio regioner i Europa, bland dem `europe-west1`. `europe-north1` och `europe-north2` finns inte med | docs.cloud.google.com/scheduler/docs/locations |
| Schemats anrop | `POST` till `run.googleapis.com/v2/…:run` med `oauth_token` | docs.cloud.google.com/run/docs/execute/jobs-on-schedule |
| Schemats konto | Kontot behöver `roles/run.invoker`, och den som knyter det till schemat `iam.serviceAccounts.actAs` | docs.cloud.google.com/scheduler/docs/http-target-auth |
| Pausat schema | "A paused job is counted as a job." 3 är gratis per faktureringskonto. Ägaren känner inte till att kontot har fler än två andra | cloud.google.com/scheduler/pricing |
| Rollen för larmpolicyn | `monitoring.alertPolicyEditor` har bara `monitoring.alertPolicies.*` | `gcloud iam roles describe` |

Underlag, kontrollerat 2026-12-29:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Rollernas innehåll | `run.developer` har `run.jobs.create`, `update`, `delete`, `run` och `run.executions.get`, men inte `run.jobs.setIamPolicy`. `artifactregistry.writer` har inte `versions.delete`. `serviceUsageConsumer` har inte `services.enable` | `gcloud iam roles describe` |
| Skapa jobb | Kräver Cloud Run Developer, Service Account User på jobbets konto och läsrätt i registret | docs.cloud.google.com/run/docs/create-jobs |
| Lagringens pris | 0,5 GiB gratis, sedan 0,000136986 dollar per GiB och timme. "Pricing applies to billing accounts, not individual Google Cloud projects." Överföring inom regionen är gratis | cloud.google.com/artifact-registry/pricing |
| Skanning | "If the Container Scanning API is enabled in either Artifact Registry or Container Registry, vulnerability scanning is turned on and billed for both products." | samma |
| Gallring | "When an artifact matches the criteria for both a delete policy and a keep policy, the artifact is kept." Körs i bakgrunden, inom ungefär ett dygn | docs.cloud.google.com/artifact-registry/docs/repositories/cleanup-policy |
| Raderad container | För tjänster: "The container image is imported by Cloud Run when deployed, so after the deployment, you can delete the image from Artifact Registry". Ingen motsvarande utfästelse hittades för jobb | docs.cloud.google.com/run/docs/deploying, docs.cloud.google.com/run/docs/create-jobs |
| Flytta en tagg | `docker buildx imagetools create` gör som förval ett index av en ensam källa. `--prefer-index=false` ger en exakt kopia med samma digest | github.com/docker/buildx, `docs/reference/buildx_imagetools_create.md` |
| Starta jobbet | `POST https://run.googleapis.com/v2/{name}:run` med scopet `cloud-platform` ger en `Operation` | docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.jobs/run |
| Läsa loggen | `entries.list` kräver `logging.logEntries.list` och godtar scopet `cloud-platform` | docs.cloud.google.com/logging/docs/reference/v2/rest/v2/entries/list |
| Jobbets resurser | "You must set a minimum of 1 CPU for a Cloud Run job", när jobbet har en container. Besvarar det som R15 inte hade kontrollerat | docs.cloud.google.com/run/docs/configuring/jobs/cpu |
| Skydd mot borttagning | `deletion_protection` är `true` som förval | terraform-provider-google, `cloud_run_v2_job` |
| Röktestets tid | `make rok` tog 14 sekunder i den första körningen | `driftsatt.yml` efter mergen av #92 |

**Kontrollerat efter beslutet** (den första driftsättningen, mergen av #93, 2026-12-29,
`docs/drift.md`):

- Tiden räcker: hela jobbet *Röktest i test* tog 43 sekunder, med jobbets körning och driftposterna.
- Cloud Runs tjänstagent får hämta containern i samma projekt utan en egen rollbindning.
- Uppladdningen till registret fungerar, och `docker buildx imagetools inspect` svarar
  `ERROR: <containern>:<taggen>: not found` när taggen saknas, som `driftsatt.yml` förutsätter.

- Taggen `aktuell` flyttas till den nya versionen när innehållet ändras. Kontrollerat i test och prod
  efter mergen av #98 (d7b2824): jobbets digest är den som taggen pekar på, och den förra versionen
  finns kvar utan taggen.

**Motivering**: Registret i ägarens modul löser ordningen första gången utan ett särskilt
engångsläge i arbetsflödet, och CI slipper en administratörsroll. En tagg efter innehållet gör att
`tofu plan` bara visar verkliga ändringar, och att de 5 sparade versionerna är 5 olika.

**Alternativ som övervägdes**:

- **Registret i `infra/sortering/`**: CI skulle behöva `artifactregistry.admin` på projektet, och
  första körningen en delad `apply` (`-target`).
- **Ett gemensamt register för test och prod**: ena miljöns konto skulle behöva en roll i den andras
  projekt (R13 håller isär dem).
- **En tagg per commit**: varje merge skulle ändra jobbet, också när bara dokument ändras
  (ägarens fråga 2026-12-29).
- **Hoppa över bygget när taggen finns**: kräver ett inloggat jobb före `bygg`. Bygget kostar bara
  några sekunder.
- **Taggar som inte går att ändra** (`immutable_tags`): hindrar också att taggar raderas, vilket kan
  stoppa gallringen.

- **Bara skriva in risken med gallringen**: en återställning görs när något redan har gått fel, och
  då ska jobbet inte kunna tappa sin container en vecka senare.

**Konsekvens**: stoppar röktestet prod och nästa merge har samma innehåll, använder test den
befintliga containern och prod en nybyggd. Källkod, basbild och paketversioner är desamma, men
filerna är inte garanterat identiska bit för bit.

Taggen `aktuell` flyttas före `tofu plan`. Misslyckas planen eller `tofu apply` pekar taggen på en
version som inte är driftsatt, och den som jobbet kör skyddas bara av regeln om de 5 senaste. Den
kan raderas först när fem nyare versioner har laddats upp och den är äldre än 7 dagar, utan att
någon driftsättning har lyckats under tiden. Nästa lyckade driftsättning flyttar taggen rätt.
