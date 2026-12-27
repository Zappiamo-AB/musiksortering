# R19. Revisionsloggen, sammanställningen och larmet (föreslaget, 2026-12-26)

Del av [research för 002-sortering](../research.md). Krav FR-009–FR-012, FR-022–FR-024 och
SC-003 i [spec.md](../spec.md). R10 punkt 6 och 7 bestämmer innehåll, lagringstid och plats.

**Beslut** (förslag till ägaren):

1. **Revisionsloggen** skrivs som en JSON-rad per post på standard ut. Cloud Run skickar
   raderna till Cloud Logging. En logg-sink i prod-projektet skickar poster med
   `jsonPayload.logg="revision"` till en egen logg-bucket i `europe-north2` som sparar dem i
   396 dagar. Samma poster finns också i `_Default` i 30 dagar. Formatet står i
   [contracts/revisionslogg.md](../contracts/revisionslogg.md).
2. **Sammanställningen** (FR-023, FR-023a) är en post med `logg="sammanstallning"` i slutet av
   varje körning, också en provkörning och en körning som avbryts av ett fel efter
   genomgången. Den ligger i `_Default` i 30 dagar. Ägaren läser den i Logs Explorer eller med
   `make sammanstallning`, som kör `gcloud logging read` på ägarens maskin. En agentsession
   läser den aldrig (R10 punkt 3).
3. **Provkörningen** (FR-022) startas med `gcloud run jobs execute` och argumentet `--prov`. Den
   gör genomgången och besluten men anropar aldrig något som ändrar Drive, och dess poster har
   `prov: true`. Porten för Drive har en variant som bara läser, och provkörningen får bara den.
4. **Larmet** (FR-024) är en larmpolicy i Cloud Monitoring på måttet
   `run.googleapis.com/job/completed_execution_count` för jobbet, med etiketten `result` för
   misslyckade körningar, till den mejlkanal som budgetlarmet redan använder (R13 punkt 5,
   provad utifrån 2026-12-26). En incident hålls öppen tills en körning lyckas, så ett avbrott
   i Drive ger ett mejl och inte ett per körning. En körning räknas som misslyckad när jobbet
   avslutas med en felkod (R16 punkt 6), också när kontrollen av pågående körningar inte går
   att göra (R15 punkt 4).
5. **Infrastrukturen** (bucket, sink, larmpolicy, jobb, schema, tjänstekonto) skrivs i
   OpenTofu (R13) i en rotmodul per miljö, `infra/sortering/`, med miljöns id i ignorerade
   filer (R13 punkt 6).

**Kostnad**: loggarna är långt under 50 GiB per projekt och månad som ingår. Att spara längre
än 30 dagar kostar 0,01 dollar per GiB och månad. Från tidigast 2027-09-01 kostar ett villkor i
en larmpolicy 0,35 dollar per månad, ungefär 4 kr, utöver det som R15 räknar fram. Det ryms
inom 10 kr per månad med intervallet 10 minuter men inte med 5 minuter.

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
| Pris | 50 GiB per projekt och månad ingår. 0,01 dollar per GiB och månad för poster som sparas längre än 30 dagar. Larmpolicyer: 0,35 dollar per månad och villkor, tidigast från 2027-09-01 | cloud.google.com/stackdriver/pricing |
| Mått för jobb | `run.googleapis.com/job/completed_execution_count` med etiketten `result` | docs.cloud.google.com/monitoring/api/metrics_gcp_p_z |

**Inte kontrollerat**: vilka värden etiketten `result` har (troligen `succeeded` och `failed`).
Det kontrolleras i testmiljön innan larmpolicyn skrivs.
