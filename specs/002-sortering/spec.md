# Feature Specification: Sortering av musikfiler i Drive

**Feature Branch**: `002-sortering`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "DJ:s som spelar för DJ Piggvar lägger musikfiler i en osorterad mapp i Zappiamos Google Drive. Tjänsten ska flytta filerna till en sorterad mapp med hierarkin genre/artist/låt, så att DJ:s kan synka ned dem och dela cue points. Saknas eller är metadata (ID3) fel ska tjänsten hämta den från en extern källa och skriva den till filen. Tjänsten körs autonomt utan att någon startar den. Varje flytt och ändring av metadata ska gå att spåra i efterhand (audit-logg)."

Alla namn på artister, låtar och filer i specen är påhittade (R7).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - En ny fil hamnar rätt utan att någon gör något (Priority: P1)

En DJ lägger en musikfil i mappen Osorterat i den delade enheten. Inom en kvart ligger filen i
mappen Sorterat under sin genre och artist, och DJ:n kan synka ned den. Ingen behöver starta
något. Varje flytt skrivs i revisionsloggen. En fil som saknar taggarna som behövs läggs i
mappen Manuell hantering i stället för på en gissad plats.

**Why this priority**: Det är hela syftet med tjänsten och den första skivan hela vägen till
produktion (spårljus). Utan den finns inget att synka. Revisionsloggen ingår redan här,
eftersom DJ:arna har fått veta att varje flytt loggas (R10 punkt 6 och 9).

**Independent Test**: Lägg påhittade filer med kända taggar i Osorterat i testmiljön, vänta på
nästa schemalagda körning och kontrollera var filerna hamnade och vad revisionsloggen innehåller.

**Acceptance Scenarios**:

1. **Given** filen `natt.mp3` i Osorterat med taggarna genre "House", artist "Ture Turbot" och
   titel "Natt i Linköping", **When** nästa schemalagda körning är klar, **Then** ligger filen
   som `Sorterat/House/Ture Turbot/Ture Turbot - Natt i Linköping.mp3` och finns inte kvar i
   Osorterat.
2. **Given** flytten i scenario 1, **When** revisionsloggen läses, **Then** finns en rad med
   tid, filens id, filnamnet före (`natt.mp3`) och efter, mapparna den flyttades från och till
   och taggarna genre, artist och titel.
3. **Given** filen `okand.mp3` i Osorterat utan genretagg, **When** körningen är klar, **Then**
   ligger filen orörd i `Manuell hantering` med samma namn, och revisionsloggen anger att
   genre saknades.
4. **Given** en körning som avbryts mitt i en flytt, **When** nästa körning är klar, **Then**
   finns filen på exakt ett ställe, med samma innehåll (MD5) som före flytten.
5. **Given** att `Sorterat/House/Ture Turbot/Ture Turbot - Natt i Linköping.mp3` redan finns
   och en ny fil med samma taggar men annat innehåll läggs i Osorterat, **When** körningen är
   klar, **Then** ligger båda filerna kvar oförändrade, den nya i `Manuell hantering`, och
   ingen fil har skrivits över.
6. **Given** filen `ny.mp3` i Osorterat som ändrades för 2 minuter sedan, **When** körningen
   är klar, **Then** ligger filen kvar i Osorterat, och den sorteras vid första körningen efter
   att den har legat orörd i 5 minuter.
7. **Given** att `Sorterat/House/Ture Turbot/Ture Turbot - Natt i Linköping.mp3` redan finns
   och en fil med exakt samma innehåll (samma MD5) läggs i Osorterat som `natt (1).mp3`,
   **When** körningen är klar, **Then** ligger `natt (1).mp3` i `Dubbletter`, filen i Sorterat
   är orörd, och revisionsloggen anger vilken fil den är en dubblett av.
8. **Given** filen `paket.zip` i Osorterat med två ljudfiler med fullständiga taggar och en
   bild, **When** körningen är klar, **Then** ligger de två ljudfilerna sorterade i Sorterat,
   bilden och `paket.zip` ligger i `Manuell hantering`, och revisionsloggen har en rad per fil.
9. **Given** filen `omslag.jpg` i Osorterat, **When** körningen är klar, **Then** ligger den i
   `Manuell hantering` med skälet "inte ett ljudformat".
10. **Given** en körning där inget nytt finns i Osorterat, **When** den körs två gånger efter
   varandra, **Then** flyttas inget och revisionsloggen får inga nya flyttrader.

---

### User Story 2 - Samma genre och artist hamnar i samma mapp (Priority: P2)

Taggarna skrivs olika av olika källor: "Hip Hop", "Hip-Hop" och "hiphop" är samma genre, och
"Ture Turbot feat. Stig Spigg" är Ture Turbots låt. Tjänsten följer regler som gör att samma
genre och samma huvudartist alltid får samma mapp, så att DJ:arna inte letar på tre ställen.
Reglerna ligger som data och kan ändras utan att koden ändras.

**Why this priority**: Utan normalisering växer Sorterat snabbt till dubbla mappar, och en
mapp som senare slås ihop flyttar filer som DJ:arna redan har cue points på. Det är billigare
att göra rätt från början, men US1 ger värde även utan.

**Independent Test**: Lägg filer med varianter av samma genre och artist i Osorterat och
kontrollera att de hamnar i en och samma mapp.

**Acceptance Scenarios**:

1. **Given** tre filer med genrerna "Hip Hop", "Hip-Hop" och "hiphop", **When** körningen är
   klar, **Then** ligger alla tre under samma genremapp, `Sorterat/Hip Hop/`.
2. **Given** en fil med artisten "Ture Turbot feat. Stig Spigg" och titeln "Kväll", **When**
   körningen är klar, **Then** ligger den som
   `Sorterat/<genre>/Ture Turbot/Ture Turbot feat. Stig Spigg - Kväll.mp3`.
3. **Given** en fil med genren "Hip Hop; Soul", **When** körningen är klar, **Then** avgör den
   första genren mappen, `Sorterat/Hip Hop/`.
4. **Given** att ägaren lägger till regeln "Deep House → House" i reglerna, **When** nästa
   körning är klar, **Then** hamnar nya filer med genren "Deep House" under `Sorterat/House/`,
   och redan sorterade filer flyttas inte.

---

### User Story 3 - Saknade taggar kompletteras från en extern källa (Priority: P3)

En fil som saknar genre, artist eller titel ska inte behöva fastna i Manuell hantering om
uppgiften går att hitta. Tjänsten slår upp filen i en extern musikdatabas, skriver de taggar
som saknades till filen och sorterar den sedan som vanligt. Varje ändrad tagg skrivs i
revisionsloggen med värdet före och efter och källan.

**Why this priority**: Minskar det manuella arbetet, men kräver ett beslut om att skicka
uppgifter till en extern tjänst (personuppgifter, R10) och att skriva i filerna, vilket rör
DJ:arnas cue points. US1 och US2 fungerar utan.

**Independent Test**: Lägg en påhittad fil utan genretagg i Osorterat i testmiljön, där den
externa källan är ersatt av en kontrollerad kopia med ett känt svar, och kontrollera taggarna,
platsen och revisionsloggen.

**Acceptance Scenarios**:

1. **Given** filen `kvall.mp3` i Osorterat med artist "Ture Turbot", titel "Kväll" och ingen
   genre, och den externa källan svarar med genren "Soul", **When** körningen är klar, **Then**
   har filen genretaggen "Soul", ligger som `Sorterat/Soul/Ture Turbot/Ture Turbot - Kväll.mp3`,
   och revisionsloggen har en rad för taggen (före: tom, efter: "Soul", källa) och en för flytten.
2. **Given** en fil utan genre där den externa källan inte hittar något, **When** körningen
   är klar, **Then** ligger filen orörd i `Manuell hantering`.
3. **Given** en fil som redan har genre, artist och titel, **When** körningen är klar,
   **Then** har tjänsten inte ändrat någon tagg i filen.
4. **Given** en fil med cue points från Serato i taggarna, **When** tjänsten har skrivit en
   saknad tagg, **Then** finns cue points kvar oförändrade när filen öppnas i Serato.
5. **Given** att den externa källan inte svarar, **When** körningen är klar, **Then** ligger
   filen kvar i Osorterat och provas igen vid nästa körning.

---

### User Story 4 - Ägaren kan provköra och följa upp (Priority: P4)

Ägaren vill se vad tjänsten skulle göra innan regler ändras, och efter varje körning vill
ägaren veta hur det gick: hur många filer som flyttades, hur många som hamnade i Manuell
hantering och varför.

**Why this priority**: Gör det tryggt att ändra regler och att följa driften. Provkörningen
krävs av constitution (princip VIII) men behövs först när reglerna börjar ändras.

**Independent Test**: Kör en provkörning mot testmiljöns delade enhet och jämför listan med
vad en riktig körning sedan gör.

**Acceptance Scenarios**:

1. **Given** två filer i Osorterat, **When** ägaren gör en provkörning, **Then** visas var
   varje fil skulle hamna, och ingen fil har flyttats eller ändrats.
2. **Given** en körning som flyttade 5 filer och lade 2 i Manuell hantering, **When** ägaren
   läser sammanställningen för körningen, **Then** står 5 flyttade och 2 till manuell
   hantering, med skälet för varje.
3. **Given** att en DJ har lagt `Sorterat/House/fel.mp3` med genren "Soul", **When** körningen
   är klar, **Then** ligger filen kvar på samma plats, och sammanställningen tar upp den som
   felplacerad med platsen den borde ha enligt taggarna.
4. **Given** en körning som misslyckas, **When** den är klar, **Then** får driftgruppen ett
   larm per e-post.

---

### Edge Cases

- En zip-fil innehåller en annan zip-fil, är lösenordsskyddad eller är trasig.
- Taggarna innehåller tecken som inte är tillåtna i ett mappnamn eller filnamn (`/`, `:`).
- Två filer med samma taggar läggs i Osorterat i samma körning.
- En DJ lägger en undermapp med filer i Osorterat.
- En fil laddas fortfarande upp när körningen börjar.
- Tusentals filer ligger i Osorterat vid första körningen, mer än en körning hinner med.
- Drive är otillgängligt eller kvoten för anrop tar slut mitt i en körning.
- Två körningar överlappar, till exempel när en lång körning inte är klar vid nästa schemalagda start.
- En fil har taggar i flera format (ID3v1 och ID3v2) som säger olika saker.
- En DJ ändrar cue points i sin synkade kopia samtidigt som tjänsten skriver en tagg i filen i Sorterat.
- En DJ lägger en fil utan genre, artist eller titel direkt i Sorterat.

## Clarifications

### Session 2026-12-26

- Q: Får tjänsten skicka uppgifter om filen till en extern tjänst (FR-017)? → A: Ja. Källan och
  den juridiska bedömningen avgörs i R14 innan US3 byggs.
- Q: Ska taggar som finns men verkar fel rättas (FR-018)? → A: Nej, bara taggar som saknas
  kompletteras.
- Q: Får tjänsten skriva i filer som redan ligger i Sorterat (FR-020)? → A: Ja, saknade taggar,
  efter ett prov med Serato. Det gäller i praktiken filer som en DJ har lagt direkt i Sorterat,
  eftersom tjänstens egna sorterade filer redan har genre, artist och titel.
- Q: Vad händer när en fil i Osorterat har samma innehåll (MD5) som en fil i Sorterat? → A: Den
  flyttas till mappen `Dubbletter` med skälet i revisionsloggen. Ägaren tömmer mappen.
- Q: Vad händer med en fil i Osorterat som inte är ett ljudformat? → A: En zip-fil packas upp
  och ljudfilerna i den sorteras. Allt annat läggs i Manuell hantering.
- Q: Vem får larmet när en körning misslyckas, och hur? → A: Driftgruppen per e-post, samma
  adress som budgetlarmet (redan provad utifrån, `docs/drift.md`). Adressen står i
  konfigurationen, inte i repot.
- Q: Hur länge ska en fil ha legat orörd i Osorterat innan tjänsten tar den? → A: 5 minuter.
- Q: Ska tjänsten flytta filer som en DJ har lagt eller flyttat direkt i Sorterat? → A: Nej,
  tjänsten flyttar aldrig något i Sorterat. Filer på fel plats tas upp i sammanställningen.

## Requirements *(mandatory)*

### Functional Requirements

**Sortering (US1)**

- **FR-001**: Tjänsten MUST flytta varje ljudfil i Osorterat till
  `Sorterat/<genre>/<artist>/<artist> - <titel>.<ändelse>` enligt filens taggar.
- **FR-002**: Tjänsten MUST köras automatiskt efter ett schema, så att en ny fil är sorterad
  inom 15 minuter (R1).
- **FR-002a**: Tjänsten MUST lämna en fil som har ändrats de senaste 5 minuterna orörd till en
  senare körning, så att en fil under uppladdning inte flyttas. Värdet står i konfigurationen.
- **FR-003**: Tjänsten MUST lägga en fil som saknar genre, artist eller titel, inte går att
  tolka eller krockar med en befintlig fil i `Manuell hantering`, aldrig på en gissad plats.
- **FR-003a**: En fil i Osorterat med samma innehåll (MD5) som en fil i Sorterat MUST flyttas
  till mappen `Dubbletter`. Tjänsten tömmer aldrig mappen.
- **FR-003b**: Tjänsten MUST packa upp en zip-fil i Osorterat och behandla ljudfilerna i den
  som om de hade lagts i Osorterat. Övriga filer i arkivet och själva zip-filen MUST läggas i
  `Manuell hantering`. En zip-fil som inte går att packa upp läggs orörd i `Manuell hantering`.
- **FR-003c**: En fil som varken är ett ljudformat eller en zip-fil MUST läggas i
  `Manuell hantering` med skälet "inte ett ljudformat".
- **FR-003d**: Tjänsten MUST aldrig flytta eller byta namn på en fil som ligger i Sorterat.
  En fil i Sorterat vars plats inte stämmer med taggarna MUST tas upp i sammanställningen
  för körningen (FR-023).
- **FR-004**: Tjänsten MUST aldrig radera eller skriva över en fil (princip VIII).
- **FR-005**: En avbruten körning MUST lämna varje fil på exakt ett ställe, och MD5-summan
  MUST vara samma före och efter flytten.
- **FR-006**: En körning MUST gå att göra om utan att något händer två gånger. En fil som redan
  är sorterad lämnas orörd.
- **FR-007**: Tjänsten MUST bara läsa de fält i Drive och de taggar som sorteringen behöver
  (genre, artist, titel). Kommentar, "encoded by" och omslagsbilder används inte (R10 punkt 5).
- **FR-008**: Tjänsten MUST ersätta tecken i taggarna som inte är tillåtna i mapp- och filnamn
  enligt en fast regel.

**Revisionslogg (US1, US3)**

- **FR-009**: Tjänsten MUST skriva en rad i revisionsloggen för varje flytt, med tid, filens
  id, filnamnet före och efter, mapparna den flyttades från och till och de taggar som
  avgjorde sorteringen (R10 punkt 6).
- **FR-010**: Tjänsten MUST skriva en rad i revisionsloggen för varje fil som läggs i
  `Manuell hantering` eller `Dubbletter`, med skälet. För en dubblett anges vilken fil den
  är en dubblett av.
- **FR-011**: Tjänsten MUST skriva en rad i revisionsloggen för varje tagg som ändras, med
  värdet före och efter och källan.
- **FR-012**: Revisionsloggen MUST sparas i 13 månader och övriga loggar i 30 dagar, i
  `europe-north2` (R10 punkt 6 och 7).

**Normalisering (US2)**

- **FR-013**: Tjänsten MUST låta samma genre skriven på olika sätt (skiftläge, bindestreck,
  mellanslag) ge samma genremapp.
- **FR-014**: Tjänsten MUST lägga en låt med medverkande artister ("feat.", "ft.", "&") i
  huvudartistens mapp och behålla hela artistfältet i filnamnet.
- **FR-015**: När en fil har flera genrer MUST den första avgöra mappen.
- **FR-016**: Reglerna för genrer och artister MUST ligga som data som ägaren kan ändra utan
  att ändra koden. En ändrad regel gäller nya filer och flyttar inte redan sorterade filer.

**Taggar från extern källa (US3)**

- **FR-017**: När genre, artist eller titel saknas MUST tjänsten slå upp filen i en extern
  musikdatabas och skriva de taggar som saknades till filen innan den sorteras. Tjänsten MUST
  skicka så lite som möjligt om filen till databasen, helst inga namn. Källan och den juridiska
  bedömningen avgörs i [R14](./research/R14-extern-kalla-for-taggar.md) innan US3 byggs, och
  texten till DJ:arna (`docs/information-till-djs.md`) uppdateras innan US3 driftsätts.
- **FR-018**: Tjänsten MUST bara komplettera genre, artist eller titel som saknas. En tagg som
  finns ändras aldrig.
- **FR-019**: Tjänsten MUST behålla alla andra taggar i filen oförändrade, särskilt cue points
  och annan data från DJ-program.
- **FR-020**: Tjänsten MAY skriva saknade taggar också i filer i Sorterat (filer som en DJ har
  lagt där direkt), men först när ett prov i testmiljön har visat att Seratos cue points finns
  kvar (SC-006).
- **FR-021**: Om den externa källan inte svarar MUST filen ligga kvar i Osorterat och provas
  igen vid nästa körning.

**Provkörning och uppföljning (US4)**

- **FR-022**: Tjänsten MUST gå att provköra, så att den visar var varje fil skulle hamna utan
  att flytta eller ändra något (princip VIII).
- **FR-023**: Tjänsten MUST skriva en sammanställning per körning: antal flyttade filer,
  antal till `Manuell hantering` med skäl, antal dubbletter, antal ändrade taggar och de filer
  i Sorterat som ligger på fel plats enligt taggarna.
- **FR-024**: Driftgruppen MUST få ett larm per e-post när en körning misslyckas, till samma
  adress som budgetlarmet. Adressen står i konfigurationen.

### Key Entities

- **Musikfil**: en ljudfil i den delade enheten. Har ett id i Drive, ett namn, en plats (mapp),
  ett innehåll (MD5) och taggar.
- **Taggar**: genre, artist och titel som avgör sorteringen. Övriga taggar (cue points med
  mera) läses inte och lämnas orörda.
- **Sorteringsplats**: platsen som taggarna ger, `<genre>/<artist>/<artist> - <titel>`.
- **Normaliseringsregel**: data som säger att en variant av en genre eller artist ska ge en
  viss mapp, till exempel "Deep House → House".
- **Körning**: en schemalagd eller manuell genomgång av Osorterat. Kan vara en provkörning.
  Har en sammanställning.
- **Revisionsrad**: en post i revisionsloggen om en flytt, en fil till manuell hantering eller
  en ändrad tagg.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 95 % av nya filer med genre, artist och titel ligger på rätt plats i Sorterat
  inom 15 minuter efter att de lades i Osorterat.
- **SC-002**: Ingen fil raderas, skrivs över eller finns på två ställen, också efter en
  avbruten körning (mäts i tester som avbryter en körning).
- **SC-003**: 100 % av flyttarna och de ändrade taggarna har en rad i revisionsloggen.
- **SC-004**: Det första beståndet på upp till 5 000 filer är sorterat inom ett dygn.
- **SC-005**: Ingen genre och ingen huvudartist finns i mer än en mapp i Sorterat på grund av
  stavningsvarianter som reglerna täcker.
- **SC-006**: Cue points finns kvar i Serato för 100 % av filerna där tjänsten har skrivit
  taggar (mäts i testmiljön och vid demon med DJ:s).
- **SC-007**: Driften kostar högst 10 kr per månad (princip VII).

## Assumptions

- Mapparna heter Osorterat, Sorterat, Manuell hantering och Dubbletter och ligger i roten av den delade
  enheten. Namnen ligger i konfigurationen.
- Låtnivån i hierarkin är filen själv (`<artist> - <titel>.<ändelse>`), inte en egen mapp per låt.
- Ljudformaten är de som DJ-programmen spelar: MP3, FLAC, M4A/AAC, AIFF och WAV.
- Filer läggs direkt i Osorterat. Undermappar sorteras som om filerna låg direkt i Osorterat.
- Ägaren hanterar `Manuell hantering` och `Dubbletter` för hand. Tjänsten flyttar aldrig
  något därifrån.
- Volymen är tusentals filer i början och därefter högst 100 per dag (R1).
- Benchmarken mot Serato, Rekordbox, Beets, MusicBrainz Picard och Lexicon DJ (R11) görs i
  `specs/002-sortering/benchmark.md` under specfasen och kan ge nya krav.
- Texten till DJ:arna (`docs/information-till-djs.md`) uppdateras om US3 skickar uppgifter
  till en extern tjänst eller skriver i filerna.
- Teknik och drift är beslutade i R1 och R13 och beskrivs inte här.
