# R15. Körningen: schema, tidsbudget, överlappning och ordning (2026-12-26)

Del av [research för 002-sortering](../research.md). Krav FR-002, FR-002a, FR-006, SC-001,
SC-004 och SC-007 i [spec.md](../spec.md), och kantfallen om tusentals filer, överlappande
körningar och två filer med samma taggar i samma körning.

**Bakgrund**: R1 beslutar ett Cloud Run-jobb som Cloud Scheduler startar, utan sparat läge
mellan körningarna. Specen lämnar till planen hur ofta jobbet körs, hur en körning som inte
hinner klart beter sig, hur två körningar hålls isär och i vilken ordning filerna behandlas.

**Beslut** (punkt 1 är ägarens beslut 2026-12-26, övriga punkter
godkända med planen):

1. **Schema**: Cloud Scheduler startar jobbet i prod var 10:e minut, utom mellan 03:00 och
   07:00 svensk tid (cron `*/10 0-2,7-23 * * *` med tidszonen `Europe/Stockholm`, så att
   sommartiden följer med). Sista körningen före pausen startar 02:50 och den första 07:00.
   En fil som läggs mellan 02:45 och 07:00 ligger på rätt plats senast 07:15 (FR-002, SC-001).
   Schemat står bara i `config/sortering/installningar.json`, som intervall, paus och tidszon.
   OpenTofu bygger cron-uttrycket ur datan. Domänen har en ren funktion som ger nästa körning
   ur samma data (med `Intl` för tidszonen, utan bibliotek), och testet för US1 scenario 12
   prövar den. Testmiljön har inget schema: röktestet
   och provkörningarna startar jobbet där (constitution VI).
2. **Resurser**: 1 vCPU och 512 MiB, en uppgift (`tasks` 1, `parallelism` 1), `maxRetries` 0.
3. **Tidsbudget**: en körning tar inga nya filer efter 8 minuter och avslutar den fil den håller
   på med. Jobbets tidsgräns är 9 minuter. Det som inte hann behandlas ligger kvar i Osorterat
   och tas av nästa körning. Kontrollen före flytten och flytten är två anrop, ungefär 2,9
   sekunder per fil (mätt i T135, avsnittet *Mätt i testmiljön*). Med 5 000 filer blir det första
   beståndet sorterat på ungefär 30 körningar, fem timmar utöver nattpausen (SC-004). Filerna i Osorterat
   behandlas först, och kontrollen av filer i Sorterat (R21 punkt 1) görs med den tid som är
   kvar. Körtiden är alltså genomgången, filerna i Osorterat och kontrollen i Sorterat.
   **Farten** (2026-12-30): den första provkörningen i prod tog 4,6 sekunder per fil. Ett anrop till
   Drive tar ungefär en sekund, oavsett om det hämtar 64 KiB eller 2 MiB, och 16 anrop samtidigt tar
   lika lång tid som ett (mätt i jobbet i test). Taggarna läses därför för högst 16 filer samtidigt,
   medan besluten fattas en fil i taget i ordningen i punkt 5. Tiden som avgör väntetiden (punkt 8)
   tas när filens läsning börjar och gäller också för beslutet, så att en fil inte bedöms utan sina
   taggar. Ett fel från Drive avbryter körningen när filens tur kommer, som förut. Läsningar som
   pågår när tidsbudgeten tar slut används inte. Väntar låtar på nya genrer slutar läsningen redan efter
   halva tidsbudgeten (R26 punkt 7).
4. **Ingen överlappning**: tidsgränsen är kortare än intervallet och schemat gör inga omförsök.
   En manuell körning kan ändå starta medan en schemalagd pågår. Jobbet frågar därför först
   Cloud Run efter andra körningar av samma jobb som pågår (`executions.list`, en körning utan
   `completionTime`), utom den egna (`CLOUD_RUN_EXECUTION`). Finns en avslutas körningen utan
   att göra något, med en rad i loggen. Startar två körningar samtidigt ser båda den andra, och då
   avstår båda (provat i test 2026-12-30). Filerna tas av nästa körning. Går frågan inte att besvara avslutas körningen som ett
   fel. En provkörning (FR-022) flyttar inget och hoppar över kontrollen.
5. **Ordning**: filerna i Osorterat behandlas efter `createdTime` och sedan Drives fil-id, båda
   stigande. Indexet över Sorterat (platser och MD5) hålls i minnet och uppdateras efter varje
   flytt. Av två filer med samma taggar och olika innehåll i samma körning får den som
   skapades först platsen, också när den väntar på nya genrer (R26 punkt 7, med ett undantag), och den andra går till `Manuell hantering` som en krock (FR-003).
   Av två filer med samma innehåll sorteras den första, och den andra är en dubblett (FR-003a, med ett undantag i R26 punkt 7).
   Omkörningen ger samma utfall, eftersom båda nycklarna är oföränderliga.
6. **Genomgången**: en körning listar alla filer i den delade enheten (`files.list` mot
   enheten, sidor om 1 000) och bygger trädet i minnet. En fil i en undermapp till Osorterat
   räknas som en fil i Osorterat, och en genremapp avgör dessutom genren (FR-013a). Mappar flyttas och raderas aldrig, inte heller tomma
   undermappar. Listningen görs en gång, när körningen startar. En fil som körningen själv
   laddar upp (en post ur en zip-fil, R18 punkt 3) läggs sist i körningens kö, med uppgifterna
   (bland annat id, MD5 och tider) från Drives svar på uppladdningen, och behandlas i samma
   körning om tidsbudgeten räcker.
7. **Kontot som startar** (2026-12-29): Cloud Scheduler startar jobbet som ett eget konto,
   `sortering-schema`, som bara finns i prod och bara har `roles/run.invoker` på jobbet. Jobbets
   eget konto kan alltså inte starta jobbet. Kontot och rollen ligger i `infra/ci/`
   (R24 punkt 11).
8. **Väntetiden** (FR-002a, ägarens beslut 2026-12-29) räknas från den senaste av `createdTime`
   och `modifiedTime`. En tid som ligger längre fram än väntetiden räknas inte, eftersom den
   kommer från en dator med fel klocka. Annars skulle filen vänta tills den tiden har passerat.
   En fil från Google Drive för datorn har båda tiderna från datorn och väntar därför bara om den
   skapades eller ändrades där nyss (R16, T166). Ägaren godtog det 2027-01-01.
9. **Schemat är pausat i kod** (`paused`) tills T104. Det startas av en PR som ändrar
   `local.sorteringen_startad` (punkt 10), så att starten är ägarens merge. Från mergen av PR E2 är
   värdet `true`. Hur schemat stoppas igen står i `docs/drift.md`, *Schemat i prod*.
10. **Spärren** (ägarens beslut 2026-12-30): pausen hindrar bara schemat, inte en körning för hand.
    En körning utan `--prov` kräver därför miljövariabeln `SORTERING` med värdet `pa`. Annars skriver
    jobbet driftposterna för start, fel och slut och avslutas med kod 1, utan att skapa någon klient
    för Drive. Det ger också larmet. Provkörningen påverkas inte. OpenTofu sätter `pa` i test och
    `av` i prod. I prod styr ett enda värde i koden, `local.sorteringen_startad`, både spärren och
    pausen i punkt 9, så PR:en för T104 ändrar bara det och proven som låser läget före starten.
    Spärren kan kringgås av den som medvetet ändrar variabeln för en körning. Alternativet att sänka
    prod-kontot till läsrätt i Drive valdes bort av ägaren.
    Efter PR:en för den begränsade körningen är värdet i prod `begransad` i stället för `av` tills
    T104 (punkt 11), och därefter `pa`. Värdet `av` finns kvar som ett sätt att stänga av helt.
11. **Den begränsade körningen** (FR-022a, ägarens beslut 2026-12-30, #109):

    | `SORTERING` | Utan argument | `--hogst=<antal>` | `--prov`, med eller utan `--hogst` |
    |-------------|---------------|-------------------|------------------------------------|
    | `pa` | Sorterar | Sorterar högst antalet | Provkör |
    | `begransad` | Slutkod 1 och en felpost | Sorterar högst antalet | Provkör |
    | Allt annat | Slutkod 1 och en felpost | Slutkod 1 och en felpost | Provkör |

    - Felposten säger vilken variabel som stoppar, och i läget `begransad` att `--hogst` krävs.
      Ingen klient för Drive skapas.
    - **Ordningen** är MD5 av filens id i Drive, stigande, och sedan id:t. Den ser slumpmässig ut men
      är likadan varje gång, så provkörningen visar samma filer som körningen tar, om inget ändras
      däremellan. En fil som väntade i provkörningen (FR-002a) kan ha väntat klart i körningen, och
      då tränga undan en av de visade. Utan `--hogst` gäller ordningen i punkt 5.
    - Bara beslutet att flytta till Sorterat räknas. En fil som väntar, eller som hoppas över före
      flytten (R16 punkt 2), räknas inte. Filer till `Manuell hantering`
      och `Dubbletter` flyttas på vägen.
    - Körningen slutar direkt när antalet är nått, med utfallet `klar` och resten i `kvar`.
      Tidsbudgeten gäller också.
    - Av två filer med samma taggar får den första i slumpordningen platsen, också när den andra är
      äldre. Det är ett undantag från punkt 5 som ägaren har godkänt. Inget skrivs över.
    - MD5 räknas ut utanför `doman`, som inte får använda Nodes moduler (R8 punkt 8 i 001-arbetssatt).
    - Ett urval som lottas om vid varje körning valdes bort, eftersom provkörningen då visar andra
      filer än körningen tar.

**Kostnad** (SC-007, 10 kr per månad): ett jobb debiteras för hela instansens livstid, minst
1 minut per körning. Gratisnivån för jobb är 240 000 vCPU-sekunder och 450 000 GiB-sekunder per
månad och faktureringskonto, gemensam för test och prod. Över den kostar en vCPU-sekund
0,000018 dollar. `europe-north2` har Tier 1-pris.

| Intervall | Körningar per månad (31 dagar) | vCPU-sekunder (1 vCPU, 1 min) | Över gratisnivån | Ungefärlig kostnad | Längsta väntan för en ny fil |
|-----------|--------------------------------|-------------------------------|------------------|--------------------|------------------------------|
| 5 min | 8 928 | 535 680 | 295 680 | 5,3 dollar, cirka 58 kr | 10 min + körtid |
| 10 min | 4 464 | 267 840 | 27 840 | 0,50 dollar, cirka 5 kr | 15 min + körtid |
| **10 min, paus 03–07 (beslutat)** | **3 720** | **223 200** | **0** | **0 kr** | 15 min + körtid, under pausen till 07:00 |
| 15 min | 2 976 | 178 560 | 0 | 0 kr | 20 min + körtid |

Med pausen blir 16 800 vCPU-sekunder kvar i gratisnivån, ungefär 280 körningar på en minut,
till röktesterna och provkörningarna i testmiljön. Minnet (512 MiB) ger 111 600 GiB-sekunder,
inom gratisnivån. Med 10 minuter
väntar en fil högst 5 minuter (FR-002a) och sedan i snitt 5 minuter till nästa körning. Andelen
som sorteras inom 15 minuter blir ungefär (10 minuter minus körtiden) delat med 10 minuter, runt
95 % när en körning tar under 30 sekunder, alltså precis vid SC-001. 0 kr förutsätter att en
körning i prod i snitt tar högst cirka 64 sekunder (240 000 vCPU-sekunder delat med 3 720
körningar), utan att räkna testmiljön. Båda är mätta i testmiljön (nedan).
Cloud Scheduler har 3 jobb gratis per faktureringskonto, och prod behöver ett.

**Mätt i testmiljön 2027-01-01** (svensk tid, T103 och T135), med påhittade filer och tiden från
körningens start till dess slut i Cloud Run:

| Körning | Tid |
|---------|-----|
| Inga nya filer, tre körningar | 8 sekunder var |
| 1, 3 och 5 filer (`--hogst`) | 12, 18 och 24 sekunder |
| 253 MP3- och WAV-filer på 1,5–3 MB | 8 minuter och 6 sekunder. 169 filer sorterades, och 84 var kvar när tidsbudgeten tog slut |

- **SC-004**: 169 filer per körning ger 30 körningar för 5 000 filer, ungefär fem timmar, och högst
  nio med nattpausen. Körningarna med `--hogst=100` i prod 2026-12-31 tog 5,4–7 minuter, alltså upp
  till 4,2 sekunder per fil. Med den farten blir det ungefär 45 körningar, sju och en halv timme och
  högst tolv med nattpausen. Båda ryms i ett dygn.
- **Kostnaden** (SC-007): en körning utan nya filer eller med några få debiteras som 1 minut, under
  gränsen på 64 sekunder i snitt. De tomma körningarna i prod 2026-12-31, med ungefär 700 filer i
  Sorterat, tog 6–9 sekunder.
  De 30 körningarna för 5 000 filer tar ungefär 12 800 av de 16 800 vCPU-sekunder som är kvar i
  gratisnivån. Med farten i prod blir det 45 körningar och ungefär 18 900, alltså 2 100 över
  gratisnivån, eller mer när testmiljön också körs. Det kostar under en krona.
- **SC-001**: körtiden är under 30 sekunder med upp till 5 filer, som uträkningen ovan förutsätter.
- Kontrollen av Sorterat (R21 punkt 1) är inte byggd och ingår inte i måtten. Tiderna mäts om med den
  i T128.

**Motivering**: tidsgränsen under intervallet gör överlappning omöjlig i det vanliga fallet
utan någon lagringstjänst, och kontrollen mot Cloud Run fångar en manuell körning. En
tidsbudget gör att ett stort bestånd beter sig som många små körningar, och varje körning
lämnar Drive i ett giltigt läge (R16). Ordningen ger samma resultat vid en omkörning
(princip VIII).

**Alternativ som övervägdes**:

- **Var 5:e minut**: håller 15 minuter med marginal men kostar ungefär 58 kr per månad,
  eftersom varje körning debiteras minst en minut.
- **Var 10:e minut hela dygnet**: ungefär 5 kr per månad. Ägaren valde pausen 03–07, eftersom
  ingen DJ behöver filerna då.
- **Mindre än 1 vCPU**: skulle halvera kostnaden vid 5 minuter, men ett jobb med en container
  måste ha minst en vCPU (R24).
- **Ett lås i Drive** (en fil eller en egenskap på mappen Osorterat): Drive har ingen
  jämförelse-och-byte, så två körningar kan båda tro att de har låset.
- **Inget skydd mot manuella körningar**: Drive tillåter flera filer med samma namn i en mapp,
  så två körningar kan lägga två olika filer på samma plats i Sorterat.
- **Drive-ändringar med `startPageToken`** (R1): kräver sparat läge.
- **Ordning efter filnamn**: två DJ:s kan ladda upp filer med samma namn. `createdTime` och id
  ändras inte.

**Underlag**, kontrollerat 2026-12-26:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Pris för jobb | Gratisnivå 240 000 vCPU-sekunder och 450 000 GiB-sekunder per månad, per faktureringskonto. 0,000018 dollar per vCPU-sekund, 0,000002 per GiB-sekund. Debiteras för instansens livstid, minst 1 minut. `europe-north2` har Tier 1-pris | cloud.google.com/run/pricing |
| Cloud Scheduler | 0,10 dollar per jobb och 31 dagar, 3 jobb gratis per faktureringskonto | cloud.google.com/scheduler/pricing |
| Miljövariabler | `CLOUD_RUN_JOB`, `CLOUD_RUN_EXECUTION`, `CLOUD_RUN_TASK_INDEX`, `CLOUD_RUN_TASK_ATTEMPT`, `CLOUD_RUN_TASK_COUNT`. Lyckad körning avslutas med kod 0 | docs.cloud.google.com/run/docs/container-contract |
| Pågående körningar | `GET https://run.googleapis.com/v2/{jobb}/executions` kräver `run.executions.list`. En körning har `completionTime` när den är klar, och `runningCount` | docs.cloud.google.com/run/docs/reference/rest/v2/projects.locations.jobs.executions |
| Drive-kvot | 325 000 kvotenheter per minut och användare. En listning kostar 100 enheter, en nedladdning 200, en ändring 50 | developers.google.com/workspace/drive/api/guides/limits |

**Kontrollerat 2026-12-29**: ett jobb med en container måste ha minst en vCPU (R24).
