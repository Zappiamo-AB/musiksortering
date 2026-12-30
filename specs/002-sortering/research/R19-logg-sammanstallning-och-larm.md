# R19. Revisionsloggen, sammanställningen och larmet (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Krav FR-009–FR-012, FR-022–FR-024 och
SC-003 i [spec.md](../spec.md). R10 punkt 6 och 7 bestämmer innehåll, lagringstid och plats.

**Beslut** (godkänt med planen):

1. **Revisionsloggen** skrivs som en JSON-rad per post på standard ut. Cloud Run skickar
   raderna till Cloud Logging. En logg-sink i prod-projektet skickar poster med
   `jsonPayload.logg="revision"` till en egen logg-bucket i `europe-north2` som sparar dem i
   396 dagar. Samma poster finns också i `_Default` i 30 dagar. Formatet står i
   [contracts/revisionslogg.md](../contracts/revisionslogg.md).
2. **Sammanställningen** (FR-023, FR-023a) är en post med `logg="sammanstallning"` i slutet av
   varje körning, också en provkörning och en körning som avbryts av ett fel efter
   genomgången. Den ligger i `_Default` i 30 dagar. Ägaren läser den i Logs Explorer eller med
   `make sammanstallning MILJO=test` eller `prod`, som kör `gcloud logging read` på ägarens maskin.
   Projektet läses ur den lokala `infra/ci/<miljö>.tfvars`, så att miljön och projektet alltid hör ihop. Saknas filen eller värdet
   körs inget, och projektets id skrivs aldrig ut. En agentsession
   läser den aldrig (R10 punkt 3).
3. **Provkörningen** (FR-022) startas med `gcloud run jobs execute` och argumentet `--prov`. Den
   gör genomgången och besluten men anropar aldrig något som ändrar Drive, och dess poster har
   `prov: true`. Porten för Drive har en variant som bara läser, och provkörningen får bara den.
4. **Larmet** (FR-024) är en larmpolicy i Cloud Monitoring på måttet
   `run.googleapis.com/job/completed_execution_count` för jobbet, med etiketten `result`
   lika med `failed`, till den mejlkanal som budgetlarmet redan använder (R13 punkt 5,
   provad utifrån 2026-12-26). Ett avbrott i Drive ger ett mejl och inte ett per körning:
   villkoret räknar felen under de senaste 20 minuterna (två intervall), så incidenten är öppen så
   länge körningarna misslyckas. Den stängs tidigast 30 minuter efter det sista felet
   (`auto_close`, det lägsta värdet), och först därefter ger ett nytt fel ett nytt mejl. Inget mejl
   skickas när den stängs. Rättat 2026-12-30: här stod att en lyckad körning stänger incidenten, men
   villkoret ser bara misslyckade körningar. En körning räknas som misslyckad när jobbet
   avslutas med en felkod (R16 punkt 6), också när kontrollen av pågående körningar inte går
   att göra (R15 punkt 4).
   Larmet finns i både test och prod, och testmiljöns behålls efter provet i T102 (ägarens beslut
   2026-12-29). Budgetlarmets kanal finns bara i prod, så test får en egen kanal till samma adress.
5. **Infrastrukturen** (bucket, sink, larmpolicy, jobb, schema, tjänstekonto) skrivs i
   OpenTofu (R13) i en rotmodul per miljö, `infra/sortering/`, med miljöns id i ignorerade
   filer (R13 punkt 6). Undantag (ägarens beslut 2026-12-29): revisionsbucketen, sinken och
   testmiljöns mejlkanal ligger i `infra/ci/`, som bara ägaren kör (R24 punkt 11).

**Kostnad**: loggarna är långt under 50 GiB per projekt och månad som ingår. Att spara längre
än 30 dagar kostar 0,01 dollar per GiB och månad. Från tidigast 2027-09-01 kostar varje mått som en
larmpolicy använder 0,35 dollar per månad, ungefär 4 kr, och 0,50 dollar per miljon punkter som den
läser. Larmen i test och prod kostar då ungefär 8 kr per månad, utöver det som R15 räknar fram. Det
ryms inom 10 kr per månad med intervallet 10 minuter men inte med 5 minuter.

**Motivering**: standard ut till Cloud Logging kräver inget bibliotek och ingen behörighet för
att skriva loggar utöver det som Cloud Run ger. En sink till en egen bucket är R10:s beslut.
Ett larm på jobbets mått fångar också fel som koden inte själv hinner logga, till exempel
när minnet tar slut.

**Alternativ som övervägdes**:

- **Sammanställningen som en fil i Drive**: lätt för ägaren att läsa, men en till sak som
  tjänsten skriver i Drive, och den skulle synkas till DJ:arna om den låg i Sorterat.
- **`@google-cloud/logging` i stället för standard ut**: ett beroende till, och ingen vinst för
  ett jobb.
- **Larm på en loggpost**: fångar inte en körning som dör innan den hinner logga.
- **Ett mejl från jobbet självt**: kräver en tjänst för e-post och en hemlighet.

**Underlag**, kontrollerat 2026-12-26:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Sink till bucket | En sink kan skicka poster som matchar ett filter till en bucket i samma projekt och får behörigheten automatiskt. Poster före sinken skickas inte | docs.cloud.google.com/logging/docs/export/configure_export_v2 |
| Bucket | Regionen väljs när bucketen skapas och kan inte ändras. Lagringstid 1–3 650 dagar | docs.cloud.google.com/logging/docs/buckets |
| Pris | 50 GiB per projekt och månad ingår. 0,01 dollar per GiB och månad för poster som sparas längre än 30 dagar. Larmpolicyer, tidigast från 2027-09-01: 0,35 dollar per månad och mått, och 0,50 dollar per miljon lästa punkter (kontrollerat 2026-12-29) | cloud.google.com/products/observability/pricing |
| Mått för jobb | `run.googleapis.com/job/completed_execution_count` med etiketten `result` | docs.cloud.google.com/monitoring/api/metrics_gcp_p_z |

**Kontrollerat i testmiljön 2026-12-29** (T096): etiketten `result` har värdena `succeeded` och
`failed`. En körning som avslutades med kod 1 syntes som `failed` i måttet inom ungefär två minuter.
Måttet hör till resurstypen `cloud_run_job`, med etiketterna `job_name`, `location` och
`project_id`. Larmpolicyn filtrerar på `result="failed"`.

**Kontrollerat 2026-12-30** (T101): utan `auto_close` stängs en incident utan nya värden efter 7
dagar, och det lägsta värdet är 30 minuter. Under tiden öppnas ingen ny incident för samma tidsserie.
`evaluation_missing_data` används inte när `duration` är 0. Måttet samplas var 60:e sekund, och larmet
kan dröja ytterligare drygt 5 minuter (docs.cloud.google.com/monitoring/alerts/concepts-indepth och
`incidents-events`, docs.cloud.google.com/monitoring/api/metrics_gcp_p_z). Mejlet prövas
i T102.

**Kontrollerat i testmiljön 2026-12-30** (T102): mejlet kom ungefär 3,5 minuter efter en misslyckad
körning, och ett nytt fel 6,5 minuter efter det första gav inget nytt mejl. En tredje
körning som misslyckades 57 minuter efter den andra gav ett nytt mejl inom 4 minuter, så larmet stängs
och kan larma igen. Körningarna står i `docs/drift.md`.
