# R10. Juridik och personuppgifter (2026-12-24)

Del av [research för 001-arbetssatt](../research.md). Uppgift T036, issue #1.

**Bakgrund**: Musiksorteringen läser musikfilernas taggar och filnamn i Zappiamos Google Drive
och flyttar filerna. Uppstartschecklistan (avsnitt B) frågar efter juridisk person, integritet,
personuppgiftsbiträden, villkor och moms. Beslutet återanvänder kraven i DJ Piggvars spec
(FR-043 med flera, R25 där) och integritetssidan på djpiggvar.zappiamo.se (ägarens beslut
2026-12-24).

**Beslut** (ägarens beslut 2026-12-24):

1. **Personuppgifter finns i filerna.** Taggarna innehåller artisternas namn. Fälten
   kommentar och "encoded by" kan innehålla en DJ:s namn eller e-post, och omslagsbilder kan
   visa ansikten. Drive anger också namn och e-post för den som senast ändrade en fil. Namn är
   personuppgifter, så sorteringen behandlar personuppgifter.
2. **Personuppgiftsansvarig** är Zappiamo AB, samma som för DJ Piggvar.
3. **Personuppgiftsbiträde** är bara Google, för Workspace (Drive) och för Cloud (Cloud Run,
   Cloud Scheduler, Cloud Logging, Artifact Registry). Båda omfattas av Googles Cloud Data
   Processing Addendum, där Google är personuppgiftsbiträde. GitHub är inte biträde, eftersom
   repot bara har påhittade testdata (R7). Anthropic är inte biträde: en agentsession får
   aldrig läsa riktiga filnamn, taggar eller loggar från Drive eller GCP.
4. **Rättslig grund** är berättigat intresse (GDPR art. 6.1 f): att ordna Zappiamos
   musikbibliotek så att DJ:arna kan synka filerna, dela cue points och göra spellistor.
   Intresseavvägningen: artisternas namn är redan offentliga i musiken som de har gett ut,
   DJ:arna laddar själva upp filerna i en mapp som är till för sorteringen, uppgifterna lämnar
   inte Zappiamos Workspace och GCP-projekt och ingen profilering görs. Intresset väger tyngre.
5. **Uppgiftsminimering** (art. 5.1 c): jobbet begär bara de fält från Drive och de taggar som
   sorteringen behöver. Kommentar, "encoded by" och omslagsbilder används inte.
6. **Revisionslogg**: jobbet skriver en rad per flyttad fil med tid, Drives fil-id, filnamnet
   före och efter, mapparna som filen flyttades från och till och de taggar som avgjorde
   sorteringen. Raden skrivs till en egen logg-bucket i `europe-north2` som sparar posterna i
   396 dagar (13 månader). Övriga loggar sparas i 30 dagar, som är förvalet i `_Default`.
   Revisionsloggen blir ett krav i domänens spec.
7. **Lagringsplats**: Drive-filerna lagras i Europa. Zappiamo har Business Standard, och
   dataregionen är satt till Europa (kontrollerat av ägaren 2026-12-24). Dataregioner omfattar
   inte loggar och cache i Workspace. GCP-resurserna och loggarna ligger i `europe-north2`
   (R1), schemat i `europe-west1` utan musikdata.
8. **Registerförteckningen** (art. 30): sorteringen sker regelbundet, så undantaget för
   företag med färre än 250 anställda gäller inte. Ägaren lägger in behandlingen i Zappiamos
   interna registerförteckning, utanför repot.
9. **Information till de registrerade** (art. 13–14), utan publik sida:
   - **DJ:arna** får informationen i en README i roten av den delade enheten i Drive, med
     texten i `docs/information-till-djs.md`, och en påminnelse om att läsa den. Då har de
     informationen (art. 13.4 och 14.5 a), och Zappiamo kan visa vad de fick och när
     (påminnelsen loggas i `docs/drift.md`). Texten uppdateras när behandlingen ändras.
   - **Artisterna** informeras inte: de går inte att nå, och deras namn är redan offentliga i
     musiken (art. 14.5 b, oproportionerlig ansträngning). Undantaget tolkas snävt och gäller
     bara namnen i taggar och filnamn.
10. **Villkor och moms** gäller inte: verktyget är internt och inget säljs.

Underlag, kontrollerat 2026-12-24:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Personuppgifter | All information som direkt eller indirekt kan knytas till en levande person. Namn räknas | imy.se/en/individuals/data-protection/introduction-to-the-general-data-protection-regulation/what-is-actually-meant-by-personal-data/, edpb.europa.eu/sme-data-protection-guide/faq-frequently-asked-questions/answer/what-personal-data_sv |
| Googles biträdesavtal | Cloud Data Processing Addendum gäller Google Cloud Platform och Google Workspace. Google är personuppgiftsbiträde när europeisk dataskyddslag gäller | cloud.google.com/terms/data-processing-terms |
| Cloud Logging | `_Default` sparar loggposter i 30 dagar om inget annat sätts. En bucket kan spara i 1–3 650 dagar | docs.cloud.google.com/logging/docs/store-log-entries, docs.cloud.google.com/logging/docs/buckets |
| Berättigat intresse (punkt 4) | Tre villkor: ett berättigat intresse finns, behandlingen är nödvändig för det och intresset väger tyngre än de registrerades. Avvägningen bör dokumenteras | imy.se/verksamhet/dataskydd/det-har-galler-enligt-gdpr/rattslig-grund/intresseavvagning/ |
| Registerförteckning (punkt 8) | Undantaget för färre än 250 anställda gäller inte när behandlingen inte är tillfällig (art. 30.5) | imy.se/verksamhet/dataskydd/det-har-galler-enligt-gdpr/fora-register-over-behandling/ |
| Informationsplikten (punkt 9) | Den som redan känner till informationen behöver inte få den igen, men den ansvarige ska kunna visa vad den registrerade fick och när. Oproportionerlig ansträngning (art. 14.5 b) tolkas snävt | imy.se/verksamhet/dataskydd/dataskydd-pa-olika-omraden/arbetsliv/tillaten-behandling--vilka-krav-galler/information-till-anstallda/, imy.se/globalassets/dokument/riktlinjer-om-oppenhet-och-information-till-registrerade.pdf |
| Workspace dataregioner | Business Standard har dataregioner på grundnivå utan extra kostnad. Loggar och cache omfattas inte | knowledge.workspace.google.com/admin/compliance/data-covered-by-data-regions |
| Workspace-utgåvan | Visas under Meny → Fakturering → Prenumerationer i admin.google.com | knowledge.workspace.google.com/admin/billing/which-edition-and-payment-plan-do-i-have |
| DJ Piggvar | Zappiamo AB personuppgiftsansvarig, biträden listade per leverantör med plats, rätten att klaga hos IMY | DJ Piggvars spec (FR-043), R25 där, djpiggvar.zappiamo.se/integritet/ |

**Alternativ som övervägdes**:

- **Bara fil-id i loggarna**: minst personuppgifter, men en flytt går inte att följa eller
  förklara i efterhand. Ägaren vill ha en revisionslogg.
- **Revisionsloggen i `_Default`**: 30 dagar räcker inte för att följa ett helt år bakåt.
- **Bara ett internt beslut, utan text till DJ:arna**: undantaget i art. 13.4 kräver att
  Zappiamo kan visa att DJ:arna har fått informationen (agentgranskningen av #42).
- **En publik integritetssida** som för DJ Piggvar: mer än som behövs för ett internt verktyg.
- **Samtycke** som rättslig grund: artisterna går inte att fråga, och ett samtycke från
  DJ:arna kan återkallas och skulle stoppa sorteringen av deras filer.
