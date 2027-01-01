# R16. Flytten i Drive, märkningen och fel från Drive (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Krav FR-003, FR-003a, FR-004, FR-004a,
FR-005, FR-006, FR-007 och FR-009 i [spec.md](../spec.md), och kantfallen om Drive som är
otillgängligt eller kvoten som tar slut.

**Bakgrund**: Princip VIII kräver att en fil aldrig raderas, skrivs över, flyttas halvt eller
finns på två ställen, också när en körning avbryts. Specen lämnar till planen hur flytten görs
i Drive och vad som händer när Drive slutar svara.

**Beslut** (godkänt med planen):

1. **En flytt är ett anrop**: `files.update` med `addParents` (målmappen), `removeParents`
   (den nuvarande föräldern), det nya namnet och märkningen (punkt 4) i samma anrop, med
   `supportsAllDrives`. I en delad enhet har en fil exakt en förälder, så filen ligger antingen
   kvar eller på sin nya plats. Om namn och föräldrar inte kan ändras i samma anrop byts namnet
   först i Osorterat och sedan flyttas filen. Båda mellanlägena är giltiga: filen finns på ett
   ställe, och nästa körning gör klart. Anropet sätter också `modifiedTime` till värdet från
   läsningen precis före, eftersom ett nytt namn eller en ny märkning annars byter det mot
   tiden för flytten (FR-005a).
2. **Kontrollen före och efter**: innan flytten läses filen igen (`files.get`) och flytten görs
   bara om den fortfarande ligger i samma mapp under Osorterat, med samma namn och samma MD5 som i
   genomgången. Annars
   hoppar körningen över filen och går vidare: ingen revisionsrad skrivs, filen räknas i `vantar`, och
   nästa körning bedömer den på nytt om den ligger kvar (ägarens beslut 2026-12-30). En fil i
   papperskorgen har kvar sin förälder i Drive men räknas inte som kvar i Osorterat. En fil som jobbet
   inte längre når, till exempel för att den har flyttats ut ur enheten, väntas ge 404 och avslutar
   körningen (punkt 6). Efter flytten
   kontrolleras svaret: föräldern är målmappen, namnet är det nya och `md5Checksum` är
   oförändrat (FR-005), och `modifiedTime` är oförändrad (FR-005a). Ett Google-dokument har ingen
   `md5Checksum`, varken före eller efter, och det räknas som oförändrat. En avvikelse avbryter körningen som ett fel (larm, FR-024).
3. **Ingen överskrivning**: tjänsten skapar aldrig innehåll med ett namn som redan finns och
   använder aldrig ett anrop som raderar eller lägger i papperskorgen. Drive tillåter flera
   filer med samma namn i en mapp, så krocken kontrolleras mot indexet i minnet (R15 punkt 5)
   innan flytten. I `Manuell hantering` och `Dubbletter` får filen nästa lediga löpnummer
   (`natt (2).mp3`, FR-004a). Adaptern för Drive har bara de anrop som behövs (lista, läsa,
   läsa ett byteintervall, hämta ett id, skapa mapp, ladda upp en ny fil, flytta), så ett anrop som raderar
   finns inte att ta till. Ett test visar att porten saknar sådana metoder.
4. **Märkningen**: en fil som tjänsten lägger i Sorterat får `appProperties` med nyckeln
   `plats` och ett hashvärde av platsen (genre och filnamn, 32 tecken). Egenskaperna är
   privata för appen och får vara högst 124 byte för nyckel och värde, därför hashvärdet och
   inte platsen själv. Hashvärdet (MD5 av platsens text i UTF-8, med `node:crypto`) räknas ut i
   adaptern för Drive, eftersom `doman` inte får importera något utanför `src/`. Domänen ger
   bara platsens text. Märkningen används för felplacerade filer (R21) och ändrar inte filens
   innehåll eller MD5.
5. **Revisionsraden skrivs före och efter**: före flytten skrivs en rad med status `paborjad`
   och alla fält i FR-009, efter flytten en rad med status `klar`. Avbryts körningen mellan
   dem finns avsikten i loggen, och filen ligger på ett av de två ställena (SC-003). Formatet
   står i [contracts/revisionslogg.md](../contracts/revisionslogg.md).
6. **Fel från Drive**: anrop som får 429, 403 med `rateLimitExceeded` eller
   `userRateLimitExceeded` eller 5xx, eller inget svar alls, görs om med exponentiell väntan (1, 2, 4, 8, 16 och 32
   sekunder plus upp till en sekund slump), högst 6 gånger. Lyckas det ändå inte avslutas
   körningen med en felkod efter den fil den höll på med. Det som hann flyttas är klart, och
   resten tas av nästa körning. Fel som inte går att göra om (400, 404, 403 av andra skäl)
   avslutar körningen direkt. Larmet går per e-post (R19).
   **Omförsök av en ändring** (ägarens beslut 2026-12-30): Drive kan ha gjort ändringen fast svaret
   uteblev eller var 5xx. Före varje omförsök efter ett sådant svar, och när ett omförsök därefter ger
   403 `teamDrivesParentLimit`, läses därför filen:

   | Filen | Följd |
   |-------|-------|
   | Ligger i målmappen med det nya namnet | Flytten är gjord, och uppgifterna från läsningen är svaret |
   | Ligger kvar i mappen den flyttas från | Flytten görs om, som ett omförsök i ordningen ovan |
   | Annars, till exempel i en annan mapp, i papperskorgen eller i målmappen med ett annat namn | Fel som avslutar körningen |

   En ny mapp får ett id som hämtas först med `files.generateIds`. Omförsöken använder samma id, och
   409 `fileIdInUse` på ett omförsök betyder att mappen redan är skapad.
7. **Fälten som läses** (FR-007, R10 punkt 5): `id`, `name`, `mimeType`, `parents`,
   `md5Checksum`, `size`, `createdTime`, `modifiedTime`, `trashed` och `appProperties`. Inte
   `lastModifyingUser`, `owners` eller andra fält med personer.

**Motivering**: ett enda anrop per flytt låter Drive hålla invarianten att filen har en
förälder. Kontrollen före och efter fångar en fil som en DJ har ändrat mitt i körningen.
Två revisionsrader gör att en avbruten körning ändå syns i loggen. En port utan raderande
anrop gör att skyddet inte hänger på att koden minns det.

**Alternativ som övervägdes**:

- **Kopiera och sedan lägga originalet i papperskorgen**: två steg och två filer under en tid,
  och ett raderande anrop.
- **Bara en revisionsrad efter flytten**: en körning som avbryts efter flytten men före raden
  lämnar en flytt utan rad (SC-003).
- **Platsen i klartext i `appProperties`**: ryms inte inom 124 byte för långa namn.
- **Ingen egen omförsökslogik**: klienten för Drive gör om vissa anrop själv, men vilka och hur
  många gånger är inte kontrollerat. En egen regel gör beteendet testbart.

**Underlag**, kontrollerat 2026-12-26:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Flytt | `files.update` med `addParents` och `removeParents`. "A file can only have one parent folder" | developers.google.com/workspace/drive/api/guides/folder |
| Delad enhet | "A shared drive item must have exactly one parent" (felet `teamDrivesParentLimit`) | developers.google.com/workspace/drive/api/guides/handle-errors |
| Fälten | `md5Checksum` för filer med binärt innehåll, `modifiedTime` "modified by anyone", `appProperties` "private to the requesting app" | developers.google.com/workspace/drive/api/reference/rest/v3/files |
| Egenskaper | Högst 30 privata egenskaper per app och fil, högst 124 byte för nyckel och värde. Sökbara med `appProperties has { key='…' and value='…' }` | developers.google.com/workspace/drive/api/guides/properties, …/guides/search-files |
| Fel och omförsök | 403 `rateLimitExceeded`, 429 och 5xx görs om med exponentiell väntan, högst 32 eller 64 sekunder | developers.google.com/workspace/drive/api/guides/limits, …/guides/handle-errors |

**Kontrollerat i testmiljön 2026-12-29** (T096), som jobbets eget konto med påhittade filer:

| Vad | Utfall |
|-----|--------|
| Namn, mapp och märkning i samma `files.update` | 200. Allt ändrades, MD5 och `createdTime` var oförändrade, och svaret stämde med en ny läsning. Reservsättet i punkt 1 behövs inte |
| `removeParents` med en mapp som inte är filens förälder | 403 `teamDrivesParentLimit`. Inget ändrades, inte heller namnet i samma anrop |
| `addParents` utan `removeParents` | 403 `teamDrivesParentLimit`. Inget ändrades |
| `modifiedTime` | Ändras av ett nytt namn och av en ny märkning, men inte av en flytt utan andra ändringar |
| `modifiedTime` satt till filens tidigare värde i samma anrop som flytten, namnet och märkningen | 200. Datumet från 2014, `createdTime` och MD5 var oförändrade |
| Ett Google-dokument i Osorterat | Har ingen `md5Checksum` |
| `alt=media` med `Range` | 206 med bara de begärda byten (R17 punkt 1) |
| `createdTime` och `modifiedTime` vid uppladdning | Båda går att sätta bakåt i tiden. Utan dem blir båda tiden för uppladdningen |

En fil som ägaren har laddat upp till den riktiga enheten har uppladdningsdagen i `createdTime` och
det gamla datumet i `modifiedTime` (ägarens iakttagelse i webbgränssnittet 2026-12-29).

**Scopet**: provkörningen begär bara `drive.readonly`. Listningen av enheten fungerar med det inne
i jobbet i test, och byteintervallen också (2026-12-30, provkörningen efter mergen av #98). Körningen
som flyttar filer behöver `drive`. Klienten som begär den finns från PR D1 och kopplas in i D2.

**Listningen kan dröja**: en nyss uppladdad fil saknades i `files.list` efter 12 sekunder och fanns med
efter någon minut (2026-12-30). En körning kan alltså missa en ny fil, och nästa tar den. Röktestet
i T082 måste räkna med det.

**Hur länge listningen dröjer** (T191, 2026-12-30), mätt i jobbet i testmiljön med samma `files.list`
som sorteringen, var annan sekund, vid ett tillfälle:

| Vad | Antal | Syns i listningen |
|-----|-------|-------------------|
| Nya filer och nya mappar | 4 filer och 4 mappar | Efter 60–62 sekunder |
| Flytt och nytt namn på en fil eller mapp som redan syns | 4 filer och 4 mappar | I nästa listning, högst 2 sekunder senare. Den gamla platsen visades aldrig |

- En flyttad fil syns alltså direkt, men ligger den i en ny genremapp känns platsen
  inte igen förrän mappen syns, ungefär en minut senare. En körning som startar innan dess kan missa
  en krock eller skapa samma mapp en gång till.
- **Schemat** har marginal: en körning tar inga nya filer efter 8 minuter och avbryts efter 9, och nästa
  startar efter 10 (R15 punkt 2 och 3).
- **Körningar för hand**: vänta minst 2 minuter efter att en körning är klar innan nästa startas,
  också mellan två omgångar med `--hogst`. En provkörning räknas inte, eftersom den inte ändrar något.
  Från T104 pausas schemat före en riktig körning för hand, och startas igen tidigast 2 minuter efter att
  den är klar (`docs/drift.md`, *Schemat i prod*).
- `Manuell hantering` och `Dubbletter` finns i enheten innan jobbet får sortera i en miljö, eftersom två
  mappar med samma namn i roten stoppar alla körningar (R20 punkt 5).

**Tiderna från Google Drive för datorn** (T166, 2027-01-01 svensk tid), med version 135 på en Mac och
påhittade filer i testmiljöns Osorterat:

| Filen på datorn | `createdTime` | `modifiedTime` |
|-----------------|---------------|----------------|
| Skapad och ändrad 2014, dragen i Finder | 2014 | 2014 |
| Nyss skapad och ändrad, kopierad med `cp -p` | Samma tid som på datorn | Samma tid som på datorn |

`createdTime` är alltså när filen skapades på datorn, inte när den lades i Drive. En provkörning 74
sekunder efter att den gamla filen lades dit ville flytta den direkt, med `vantar` 0. Väntetiden i
FR-002a gäller därför inte en fil som skapades och ändrades på datorn för mer än 5 minuter sedan och
läggs till på det sättet, och kontrollen i punkt 2 är det som skyddar en fil som ändras. **Ägarens
beslut 2027-01-01**: det godtas, och DJ:arna får rådet att rätta taggarna och välja genremapp innan
filen läggs i Osorterat. En annan väntetid, till exempel med tiden i Drives ändringslogg, valdes bort. En fil som är nyss skapad men har ett gammalt ändringsdatum är inte
prövad.

**Förhämtat id för en mapp** (T185, 2026-12-30), provat i testmiljöns delade enhet som jobbets konto:

| Vad | Utfall |
|-----|--------|
| `files.generateIds` och `files.create` med id:t, i enhetens rot och i en ny mapp | 200, och mappen har id:t |
| Samma `files.create` en gång till | 409 `fileIdInUse`, i båda fallen |
| `files.list` på namnet direkt efteråt | Mappen fanns inte med. Att leta efter den i listningen räcker alltså inte |

Google beskriver id:n för mappar och svaret 409, men nämner inte delade enheter
(developers.google.com/workspace/drive/api/guides/create-file, kontrollerat 2026-12-30).

En fil som en DJ hinner flytta mellan kontrollen och flytten ger alltså ett fel som inte görs om
(punkt 6), och filen är orörd. En fil som flyttas till Osorterat inom enheten får ingen ny tid och
väntar därför inte.
