# Feature Specification: Sortering av musikfiler i Drive

**Feature Branch**: `002-sortering`

**Created**: 2026-12-26

**Status**: Godkänd av ägaren 2026-12-26, med förbehållet att genrelistan konsolideras med förslagen i en senare session. Ändringen för #134 (FR-016a, FR-016b och US2 s9–s14) godkänd av ägaren 2027-01-01. Ändringen för #145 (FR-016c) godkänd av ägaren 2027-01-01

**Input**: User description: "DJ:s som spelar för DJ Piggvar lägger musikfiler i en osorterad mapp i Zappiamos Google Drive. Tjänsten ska flytta filerna till en sorterad mapp med hierarkin genre/artist/låt, så att DJ:s kan synka ned dem och dela cue points. Saknas eller är metadata (ID3) fel ska tjänsten hämta den från en extern källa och skriva den till filen. Tjänsten körs autonomt utan att någon startar den. Varje flytt och ändring av metadata ska gå att spåra i efterhand (audit-logg)."

Alla namn på artister, låtar och filer i specen är påhittade (R7).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - En ny fil hamnar rätt utan att någon gör något (Priority: P1)

En DJ lägger en musikfil i mappen Osorterat i den delade enheten. Inom en kvart ligger filen i
mappen Sorterat under sin genre, och DJ:n kan synka ned den. Genrerna i Sorterat är
DJ:arnas egen indelning (genrelistan), inte vilka genrer som helst. Ingen behöver starta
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
   som `Sorterat/House/Ture Turbot - Natt i Linköping.mp3` och finns inte kvar i
   Osorterat.
2. **Given** flytten i scenario 1, **When** revisionsloggen läses, **Then** finns en rad med
   tid, filens id, filnamnet före (`natt.mp3`) och efter, mapparna den flyttades från och till
   och taggarna genre, artist och titel.
3. **Given** filen `polka.mp3` i Osorterat med genren "Polka", som inte finns i genrelistan
   och inte har någon mappningsregel, **When** körningen är klar, **Then** ligger filen orörd i
   `Manuell hantering`, och revisionsloggen anger skälet "okänd genre: Polka".
   En fil med genren "house " (gemener och avslutande blanksteg) hamnar däremot under
   `Sorterat/House/`.
4. **Given** filen `okand.mp3` i Osorterat utan genretagg, **When** körningen är klar, **Then**
   ligger filen orörd i `Manuell hantering` med samma namn, och revisionsloggen anger att
   genre saknades.
5. **Given** en körning som avbryts mitt i en flytt, **When** nästa körning är klar, **Then**
   finns filen på exakt ett ställe, med samma innehåll (MD5) som före flytten.
6. **Given** att `Sorterat/House/Ture Turbot - Natt i Linköping.mp3` redan finns
   och en ny fil med samma taggar men annat innehåll läggs i Osorterat, **When** körningen är
   klar, **Then** ligger båda filerna kvar oförändrade, den nya i `Manuell hantering`, och
   ingen fil har skrivits över.
7. **Given** filen `ny.mp3` i Osorterat som ändrades för 2 minuter sedan, **When** körningen
   är klar, **Then** ligger filen kvar i Osorterat, och den sorteras vid första körningen efter
   att den har legat orörd i 5 minuter.
8. **Given** att `Sorterat/House/Ture Turbot - Natt i Linköping.mp3` redan finns
   och en fil med exakt samma innehåll (samma MD5) läggs i Osorterat som `natt (1).mp3`,
   **When** körningen är klar, **Then** ligger `natt (1).mp3` i `Dubbletter`, filen i Sorterat
   är orörd, och revisionsloggen anger vilken fil den är en dubblett av.
9. **Given** filen `paket.zip` i Osorterat med två ljudfiler med fullständiga taggar och en
   bild, **When** körningen är klar, **Then** ligger de två ljudfilerna sorterade i Sorterat,
   bilden och `paket.zip` ligger i `Manuell hantering`, och revisionsloggen har en rad per fil.
10. **Given** filen `omslag.jpg` i Osorterat, **When** körningen är klar, **Then** ligger den i
   `Manuell hantering` med skälet "inte ett ljudformat".
11. **Given** en körning där inget nytt finns i Osorterat, **When** den körs två gånger efter
   varandra, **Then** flyttas inget och revisionsloggen får inga nya flyttrader.
12. **Given** filen `natt.mp3` i Osorterat klockan 03:30, **When** klockan är 07:15, **Then**
   ligger filen i Sorterat, och ingen körning har gjorts mellan 03:00 och 07:00.

---

### User Story 2 - Samma genre hamnar i samma mapp (Priority: P2)

Genretaggarna säger sällan exakt det som står i genrelistan: "Deep House" och "Nu Disco" ska
hamna i House och Disco. Mappningsregler översätter genretaggar till genrelistan, så att samma
låttyp alltid får samma mapp och färre filer hamnar i Manuell hantering. Artisten ger ingen mapp,
men filnamnet börjar med den, så att en artists låtar ligger intill varandra. Reglerna ligger som data och kan ändras
utan att koden ändras.

**Why this priority**: Utan normalisering växer Sorterat snabbt till dubbla mappar, och en
mapp som senare slås ihop flyttar filer som DJ:arna redan har cue points på. Det är billigare
att göra rätt från början, men US1 ger värde även utan.

**Independent Test**: Lägg filer med varianter av samma genre i Osorterat och
kontrollera att de hamnar i en och samma mapp.

**Acceptance Scenarios**:

1. **Given** regeln "Nu Disco → Disco" och två filer med genrerna "Nu Disco" och "nu disco",
   **When** körningen är klar, **Then** ligger båda under `Sorterat/Disco/`.
2. **Given** en fil med artisten "Ture Turbot feat. Stig Spigg" och titeln "Kväll", **When**
   körningen är klar, **Then** ligger den som
   `Sorterat/<genre>/Ture Turbot feat. Stig Spigg - Kväll.mp3`.
3. **Given** en fil med genren "Disco; Pop", **When** körningen är klar, **Then** avgör den
   första genren mappen, `Sorterat/Disco/`.
4. **Given** att ägaren lägger till regeln "Deep House → House" i reglerna, **When** nästa
   körning är klar, **Then** hamnar nya filer med genren "Deep House" under `Sorterat/House/`,
   och redan sorterade filer flyttas inte.
5. **Given** att genrelistan inte har "Techno" och ingen regel finns, och tre filer med genren
   "Techno" har lagts i Manuell hantering, **When** ägaren läser sammanställningen, **Then**
   föreslås "Techno" som ny genre eller mappningsregel, med antalet filer (3).
6. **Given** filen `natt.mp3` med genren "Pop", artisten "Ture Turbot" och titeln "Natt" i
   `Osorterat/Rock/`, och att Rock och Pop finns i genrelistan, **When** körningen är klar, **Then**
   ligger filen som `Sorterat/Rock/Ture Turbot - Natt.mp3`, med oförändrad genretagg, och
   mappen `Osorterat/Rock/` ligger kvar.
7. **Given** filen `kvall.mp3` utan genretagg, med artisten "Ture Turbot" och titeln "Kväll", i
   `Osorterat/Rock/`, **When** körningen är klar, **Then** ligger filen som
   `Sorterat/Rock/Ture Turbot - Kväll.mp3`.
8. **Given** att genrelistan har Dance och Dance/Techno, och två filer med artisten "Ture Turbot": en
   med genren "Dance" och titeln "Natt" och en med genren "Dance/Techno" och titeln "Kväll", **When**
   körningen är klar, **Then** ligger de som `Sorterat/Dance/Ture Turbot - Natt.mp3` och
   `Sorterat/Dance/Techno/Ture Turbot - Kväll.mp3`.
9. **Given** att `House/Orkester` varken finns i genrelistan eller som genremapp, och filen `natt.mp3`
   i Osorterat med genren "1 HOUSE ORKESTER", en giltig signatur, artisten "Ture Turbot" och titeln
   "Natt", **When** körningen är klar, **Then** ligger filen som
   `Sorterat/House/Orkester/Ture Turbot - Natt.mp3`, och mappen `Sorterat/House/Orkester/` är märkt
   som en skapad genre.
10. **Given** att tjänsten har skapat genren House/Orkester, och filen `kvall.mp3` i Osorterat med genren
    "1 house orkester", artisten "Ture Turbot" och titeln "Kväll", utan signatur, **When** körningen är
    klar, **Then** ligger filen som `Sorterat/House/Orkester/Ture Turbot - Kväll.mp3`.
11. **Given** filen `dag.mp3` i Osorterat med genren "1 HOUSE ORKESTRER" och en signatur som räknades ut
    för "1 HOUSE ORKESTER", **When** körningen är klar, **Then** ligger filen i `Manuell hantering` med
    skälet "okänd genre: 1 HOUSE ORKESTRER", och ingen ny mapp finns i Sorterat.
12. **Given** att någon har skapat mappen `Sorterat/House/Orkester/` för hand, och filen `dag.mp3` i
    Osorterat med genren "1 HOUSE ORKESTER" utan signatur, **When** körningen är klar, **Then** ligger
    filen i `Manuell hantering` med skälet "okänd genre: 1 HOUSE ORKESTER".
13. **Given** filen i scenario 9, **When** ägaren gör en provkörning, **Then** visas platsen
    `Sorterat/House/Orkester/Ture Turbot - Natt.mp3` och att genren skulle skapas, och ingen mapp skapas.
14. **Given** att genrelistan har Radio/Hip-hop men ingen regel för "3 RADIO HIP HOP", och filen `natt.mp3`
    i Osorterat med genren "3 RADIO HIP HOP", en giltig signatur, artisten "Ture Turbot" och titeln "Natt",
    **When** körningen är klar, **Then** ligger filen som `Sorterat/Radio/Hip-hop/Ture Turbot - Natt.mp3`,
    och mappen `Sorterat/Radio/Hip hop/` finns inte.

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
   genre, och den externa källan svarar med genren "Disco", **When** körningen är klar, **Then**
   har filen genretaggen "Disco", ligger som `Sorterat/Disco/Ture Turbot - Kväll.mp3`,
   och revisionsloggen har en rad för taggen (före: tom, efter: "Disco", källa) och en för flytten.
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
3. **Given** att en DJ har lagt `Sorterat/House/fel.mp3` med genren "Disco", **When** körningen
   är klar, **Then** ligger filen kvar på samma plats, och sammanställningen tar upp den som
   felplacerad med platsen den borde ha enligt taggarna.
4. **Given** en körning som misslyckas, **When** den är klar, **Then** får driftgruppen ett
   larm per e-post.
5. **Given** fyra ljudfiler med fullständiga taggar och olika platser i Osorterat, **When** ägaren
   gör en körning med högst 2 låtar, **Then** ligger exakt 2 av dem i Sorterat, de andra 2 ligger
   orörda i Osorterat, och sammanställningen har 2 flyttade och 2 kvar.
6. **Given** samma fyra filer, **When** ägaren gör en provkörning med högst 2 låtar och sedan en
   körning med högst 2 låtar, **Then** har provkörningen inte flyttat något, och körningen flyttar
   samma 2 filer till samma platser som provkörningen visade.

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
- En MP3 har två ID3v2-taggar efter varandra, i olika versioner, och genren står bara i den ena (FR-007a).
- En M4A har två genrefält som säger olika: `©gen` med text och det äldre `gnre` med ett nummer (FR-007b).
- En DJ ändrar cue points i sin synkade kopia samtidigt som tjänsten skriver en tagg i filen i Sorterat.
- En DJ lägger en fil utan genre, artist eller titel direkt i Sorterat.
- En mappningsregel pekar på en genre som inte finns i genrelistan.
- En skapad genremapp byter namn eller tas bort, eller finns två gånger med olika skiftläge (FR-016a).
- En körning avbryts efter att en zip-fil har packats upp men innan zip-filen har lagts i
  `Manuell hantering`.

Kantfallen om drift och samtidighet (Drive otillgängligt eller kvoten slut, överlappande
körningar, en avbruten uppackning, ID3v1 och ID3v2 som säger olika, en DJ som ändrar cue points
under en taggskrivning, två filer med samma taggar men olika innehåll i samma körning, där
ordningen måste vara densamma vid en omkörning, och en fil utan genre, artist eller titel direkt
i Sorterat, som tas upp i sammanställningen enligt FR-023 eller inte) avgörs i planen, inom ramen för princip VIII: inget raderas, ingen fil
flyttas halvt eller dubbelt och en ny körning ger samma resultat.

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
- Q: Vilka genrer får finnas i Sorterat? → A: Bara de i genrelistan, som ägaren och DJ:arna
  har börjat på i ett kalkylark i Drive (House, Lounge, Pop, EDM, Disco). Okända genrer läggs
  i Manuell hantering, och sammanställningen föreslår nya genrer utifrån filerna, också utifrån
  svaren från den externa källan när US3 finns.
- Q: Var ligger genrelistan och mappningsreglerna? → A: I repot som konfiguration, en enda
  auktoritativ källa. Kalkylarket används för diskussion.
- Q: Hör taggarna i kalkylarket (#svenskt, #mashup, decennier med flera) till spec 002? → A:
  Nej, de blir en senare spec.
- Q: Ska samma låt i olika format (MP3 och FLAC) räknas som dubblett? → A: Nej, båda ligger kvar
  bredvid varandra i samma mapp (benchmark B9).
- Q: Är "&" en avgränsare för medverkande artister? → A: Nej, bara "feat." och "ft.". En duo som
  "Ture & Stig" får en egen mapp. (Artistmapparna togs bort 2026-12-31, se nedan.)
- Q: Hör Ogg till ljudformaten? → A: Ja.
- Q: Vad händer när en fil med samma namn redan ligger i `Manuell hantering` eller `Dubbletter`?
  → A: Filen får ett löpnummer före ändelsen, till exempel `natt (2).mp3`, och revisionsraden
  anger det nya namnet.
- Q: Behöver sorteringen gå på natten? → A: Nej, inte mellan 03:00 och 07:00 svensk tid. Det
  håller körningarna inom gratisnivån (ägarens beslut 2026-12-26 under planen, R15).
- Q: Ska filer som tjänsten packar upp ur en zip-fil vänta 5 minuter (FR-002a)? → A: Nej, de
  sorteras i samma körning, så att US1 scenario 9 och 15 minuter gäller (ägarens beslut
  2026-12-26 efter agentgranskningen av #69).
- Q: Ska en uppackad fil som läggs tillbaka i Osorterat slippa väntetiden (FR-002a)? → A: Nej,
  den väntar som andra filer, och det gör inget om tidskravet då överskrids (ägarens beslut
  2026-12-27 efter agentgranskningen av #69).
- Q: Vilken tid räknas väntetiden från (FR-002a), när en uppladdad fil kan behålla sin gamla
  ändringstid från datorn? → A: Den senaste av när filen skapades i Drive och när den ändrades
  (ägarens beslut 2026-12-29).
- Q: Ska filens ändringsdatum, till exempel från 2014, vara kvar när filen har sorterats? → A: Ja
  (FR-005a, ägarens beslut 2026-12-29).
- Q: Vilka artister får filnamnet när filen har flera artister som egna värden i taggen? → A: Alla,
  med kommatecken emellan (FR-014, ägarens beslut 2026-12-30).
- Q: Provkörningen i prod visade att nästan ingen genretagg i Osorterat är en genre i listan. Vart
  ska de? → A: Genrelistan får Dance, Techno, Hip-hop, Rock och Bugg, och undermapparna Punk och
  R&B i Övriga genrer. Regler översätter DJ:arnas genretaggar, där det mest specifika ordet avgör
  och Radio annars ger Pop (FR-003e, FR-013, ägarens beslut 2026-12-30). Årtiondet och genrens
  delar som filtertaggar hör till #57. (Genrelistan och reglerna ersattes 2026-12-31, se nedan.)
- Q: Den andra provkörningen i prod gick igenom alla 721 filer, och 31 hade en okänd genre. Vart ska
  de genretaggarna? → A: Enligt tabellen (FR-003e, FR-013, ägarens beslut 2026-12-30). Mappen väljs
  efter hur ägaren som DJ letar musik under ett set. Det går före principen att det mest specifika
  ordet avgör, och är skälet till de två första raderna. `5 OTHER` får ingen regel, så de filerna
  läggs i `Manuell hantering`. (Tabellen ersattes 2026-12-31, se nedan.)

  | Genretagg | Genre |
  |-----------|-------|
  | `2 DANCE ELECTRONIC DISCO` | Dance |
  | `2 DANCE REMIX HIP HOP` | Hip-hop |
  | `R&B/Soul` | Övriga genrer/R&B |
  | `Alternative` | Pop |
  | `Electronic` | EDM |
  | `2 DANCE BREAK BEAT`, `2 DANCE BIG BEAT` | Övriga genrer/Breakbeat (ny) |
  | `2 RADIO LATIN`, `3 DANCE LATIN` | Övriga genrer/Latin (ny) |

- Q: En genre i en undermapp matchar bara sitt hela namn. Vart ska filer med taggen `Latin` eller
  `Breakbeat`? → A: Till `Övriga genrer/Latin` och `Övriga genrer/Breakbeat`, genom en regel var, som
  för `Punk` och `R&B` (FR-003e, FR-013, ägarens beslut 2026-12-30). (Ersatt 2026-12-31, se nedan.)
- Q: Hur börjar sorteringen i prod i liten skala, utan att något flyttas ut ur Osorterat? → A: Med en
  begränsad körning som ägaren startar för hand (FR-022a, ägarens beslut 2026-12-30, #109):

  | Fråga | Beslut |
  |-------|--------|
  | Första omgången | 20 låtar |
  | Vad som räknas | Bara låtar som hamnar i Sorterat. Filer som går till `Manuell hantering` på vägen räknas inte |
  | Vilka | Slumpmässiga, i en ordning som är likadan varje gång, så att provkörningen visar samma låtar |
  | Nästa omgång | Samma kommando igen tar de följande |
  | Högsta antal | 100 per körning |
  | Två filer med samma taggar | Den som kommer först i slumpordningen får platsen, också när den andra är äldre. Den andra blir en krock |
  | Prod före T104 | Får sortera riktiga filer, men bara i en begränsad körning som ägaren startar. Schemat är pausat |
- Q: Hur rättar ägaren genren för en låt som sorteras fel, utan att ändra taggen i filen? → A: Genom
  att lägga låten i en undermapp i Osorterat som heter som genren (FR-013a, ägarens beslut
  2026-12-30, #117):

  | Fråga | Beslut |
  |-------|--------|
  | Vilka mappar | De som heter som en genre i genrelistan, oavsett skiftläge, direkt i Osorterat |
  | Genrer med undermapp | `Osorterat/Radio/Punk/` ger Radio/Punk. `Osorterat/Punk/` räknas inte |
  | Mappar inne i en genremapp | Följer genremappen: `Osorterat/Rock/Nytt album/` ger Rock |
  | Andra mappar | Genretaggen avgör, som förut |
  | Genretaggen saknas eller är okänd | Mappen avgör, så låten sorteras |
  | Artisten och titeln | Ur taggarna. Saknas någon går låten till `Manuell hantering` |
  | Genretaggen i filen | Ändras inte |
  | Tomma genremappar | Ligger kvar i Osorterat |
  | En låt som redan har sorterats fel | Läggs tillbaka i en genremapp i Osorterat och sorteras om dit |
- Q: Genretaggarna är en hierarki, som `2 RADIO ROCK`. Ska mapparna följa den? → A: Ja, i två nivåer:
  det första ordet är den yttre mappen, och resten av taggen är undermappen (FR-003e, FR-013, ägarens
  beslut 2026-12-31). Siffran används inte. Det är ägarens eget system för att hitta snabbt under ett
  set, och det ersätter genrerna och reglerna från 2026-12-30:

  | Genre | Genretaggar |
  |-------|-------------|
  | House/Electro | `1 HOUSE ELECTRO` |
  | House/Dance | `1 HOUSE DANCE` |
  | House/Mashup | `1 HOUSE MASHUP` |
  | Dance | `2 DANCE`, `2 DANCE ELECTRONIC DISCO` |
  | Dance/Pop | `2 DANCE POP` |
  | Dance/Euro disco | `2 DANCE EURO DISCO` |
  | Dance/Hip-hop | `2 DANCE HIP HOP`, `2 DANCE HIP-HOP`, `2 DANCE REMIX HIP HOP`, `2 DANCE REMIX HIP-HOP` |
  | Dance/Techno | `2 DANCE TECHNO` |
  | Dance/Breakbeat | `2 DANCE BREAK BEAT`, `2 DANCE BIG BEAT` |
  | Dance/Latin | `3 DANCE LATIN` |
  | Radio/Pop | `2 RADIO POP`, `2 RADIO BRIT POP` |
  | Radio/Pop svenskt | `2 RADIO POP SVENSKT` |
  | Radio/Hip-hop | `2 RADIO HIP HOP`, `2 RADIO HIP-HOP` |
  | Radio/Disco | `2 RADIO DISCO` |
  | Radio/70-tal | `2 RADIO 70s` |
  | Radio/80-tal | `2 RADIO 80s` |
  | Radio/Rock | `2 RADIO ROCK` |
  | Radio/Alternative | `2 RADIO ALTERNATIVE` |
  | Radio/R&B | `2 RADIO R&B` |
  | Radio/Bugg | `2 RADIO BUGG` |
  | Radio/Latin | `2 RADIO LATIN` |
  | Radio/Punk | `2 RADIO PUNK` |
  | Set/Avslut | `9 SET AVSLUT` |
  | (`Manuell hantering`) | `5 OTHER` och alla andra taggar, också vanliga som `House` och `Pop`. En tagg som är exakt en genres namn, som `Dance`, matchar ändå listan (FR-003e) |

  Ägaren döper om `HIP HOP` till `HIP-HOP`, så båda skrivsätten har regler. Set/Avslut är för låten som
  avslutar ett set. 70-tal och 80-tal är genrer här. Radio/Pop svenskt är också
  en genre (ägarens beslut 2026-12-31, T204). Årtionden och `#svenskt` som filtertaggar hör fortfarande till #57.
- Q: Vart ska låtar med bara `2 DANCE`? → A: Direkt i `Sorterat/Dance/`, bredvid undermapparna. En genre
  får alltså vara den yttre mappen för andra genrer (FR-003e, ägarens beslut 2026-12-31).
- Q: Ska låtarna ligga i en mapp per artist? → A: Nej, artistmapparna tas bort i hela Sorterat (FR-001,
  FR-014, ägarens beslut 2026-12-31):

  | Fråga | Beslut |
  |-------|--------|
  | Platsen | `Sorterat/<genre>/<artist> - <titel>.<ändelse>` |
  | Medverkande artister | Hela artistfältet står i filnamnet, som förut |
  | Sökvägen är för lång | Titeln kortas. Artisten utelämnas aldrig (FR-008b) |
  | Regler för artister | Utgår, eftersom artisten inte ger någon mapp |
  | Låtarna från den första omgången i prod | Tjänsten flyttar dem inte (FR-003d). Ägaren kan lägga tillbaka dem i Osorterat, och då sorteras de om |
- Q: Vilken genre får låtarna i en zip-fil som ligger i en genremapp i Osorterat? → A: Genremappens
  (FR-003b, FR-013a, ägarens beslut 2026-12-30, #121):

  | Zip-filen | Låtarnas genre |
  |-----------|----------------|
  | `Osorterat/Radio/Rock/album.zip` | Radio/Rock |
  | `Osorterat/Radio/Rock/Nytt album/album.zip` | Radio/Rock |
  | `Osorterat/album.zip` | Genretaggens |
  | `Osorterat/album.zip`, med låtarna i mappen `Radio/Rock` inne i arkivet | Genretaggens. Arkivets mappar används inte |
- Q: Vilken tagg gäller när en fil har flera ID3v2-taggar efter varandra? → A: Den första, och fält som
  saknas där hämtas ur nästa (FR-007a, ägarens beslut 2026-12-31, #125):

  | Fält | Första taggen | Andra taggen | Tjänsten använder |
  |------|---------------|--------------|-------------------|
  | Genre | `2 RADIO ROCK` | saknas | `2 RADIO ROCK` |
  | Artist | saknas | `Ture Turbot` | `Ture Turbot` |
  | Titel | `Natt` | `Dag` | `Natt` |
- Q: Vilken genre gäller när en M4A har både `©gen` och `gnre`? → A: `©gen`, oavsett ordningen i filen
  (FR-007b, ägarens beslut 2026-12-31, #127):

  | `©gen` | `gnre` | Tjänsten använder |
  |--------|--------|-------------------|
  | `2 RADIO ROCK` | numret för Pop | `2 RADIO ROCK` |
  | tom eller bara blanksteg | numret för House | `House` |
  | saknas | numret för House | `House` |
- Q: Google Drive för datorn skickar med filens egna tider från datorn (T166), så väntetiden gäller
  oftast inte där. Ska den byggas om? → A: Nej, det godtas. DJ:arna får rådet att rätta taggarna och
  välja genremapp innan låten läggs i Osorterat (FR-002a, ägarens beslut 2027-01-01):

  | Fil som läggs i Osorterat | Väntar |
  |---------------------------|--------|
  | Via Google Drive för datorn, skapad och ändrad på datorn i går | Nej |
  | Via Google Drive för datorn, skapad på datorn för 2 minuter sedan | Ungefär 3 minuter till |
  | Via drive.google.com, oavsett ålder | 5 minuter från uppladdningen |
- Q: Hur skapas en ny genre utan kodändring? → A: Genreredigeraren signerar genretaggen, och tjänsten
  skapar mappen när signaturen stämmer (FR-003e, FR-016a, FR-016b, ägarens beslut 2027-01-01, #134):

  | Fråga | Beslut |
  |-------|--------|
  | Signaturen | En kontrollsumma av genretaggen, utan hemlig nyckel, i ett eget fält. Den skyddar mot misstag, inte mot någon som vill efterlikna den. Alla med verktyget får skapa genrer |
  | Vad skapar en genre? | En låt med giltig signatur, artist och titel, vars genretagg börjar med en siffra. Annars skulle `Deep House` ge `Deep/House` |
  | Mappens namn | `1 HOUSE ORKESTER` ger `House/Orkester` och `4 LOUNGE` ger `Lounge`. Stor första bokstav i varje mappnamn, resten små: `1 HOUSE HIP HOP` ger `House/Hip hop`. En mapp som finns behåller sitt skrivsätt |
  | Nya yttre mappar | Får skapas |
  | Särskrivna ord | En signerad `3 RADIO HIP HOP` använder genren `Radio/Hip-hop` som finns. Siffran, skiftläget och skillnaden mellan bindestreck och mellanslag räknas inte. En osignerad går till `Manuell hantering` |
  | Särskrivna ord först i taggen | `3 HIP HOP` ger `Hip/Hop`. Den som vill ha en mapp skriver `3 HIP-HOP`, som ger `Hip-hop`, och verktyget tipsar om det |
  | Ordningen | Genrelistan och reglerna i repot, sedan genrerna som tjänsten har skapat, sist signaturen |
  | Flera låtar i samma körning | De signerade låtarna skapar sina genrer först, så ordningen spelar ingen roll |
  | Fler filer än en körning hinner läsa | Läsningen slutar efter halva tidsbudgeten när låtar väntar, och sedan avgörs de. En osignerad låt kan då gå till `Manuell hantering` innan den signerade är läst |
  | En signerad låt som krockar | Går till `Manuell hantering` och skapar ingen genre. Nästa signerade låt utan krock skapar den |
  | `5 OTHER` | `Manuell hantering`, också med signatur. I en genremapp i Osorterat avgör mappen, som för andra genretaggar |
  | En mapp som någon har skapat för hand | Ingen genre. En signerad låt gör den till en genre: mappen används och märks. `1 HOUSE` med signatur gör alltså House till en genre |
  | En genremapp i Osorterat | Skapade genrer gäller där också: `Osorterat/House/Orkester/`. En låt i en undermapp som inte är en känd genre väntar tills körningens nya genrer är skapade |
  | Mappen byter namn | Genren får det nya namnet. En osignerad låt med den gamla taggen går till `Manuell hantering`, och en signerad skapar den gamla mappen igen |
  | Mappen tas bort | Genren försvinner, tills en signerad låt skapar den igen |
  | Provkörning | Visar mappen som skulle skapas, men skapar inget |
  | I verktyget | En genre som inte finns visas som mapp och bekräftas innan låten signeras. Ett byte av genre tar bort den gamla signaturen, och ångra återställer båda |
- Benchmarken (benchmark.md, B1–B7) gav FR-005, FR-008, FR-008a, FR-017a, FR-019, FR-019a och
  två antaganden.

Dubbletterna, före fas 3 (ägarens beslut 2027-01-01, #72):

| Fråga | Beslut |
|-------|--------|
| Flera filer i Sorterat har samma innehåll som den nya | Den som skapades först i Drive anges, och sedan den med lägst id |
| Skälet i revisionsraden | `dubblett av House/Ture Turbot - Natt i Linköping.mp3`, utan `Sorterat/` som i en krock |
| Filen som den är en dubblett av | Id och sökväg från enhetens rot: `Sorterat/House/Ture Turbot - Natt i Linköping.mp3` |
| Taggarna i raden för en dubblett | Är med när de gick att läsa |
| Dubbletter i en begränsad körning (FR-022a) | Räknas inte i antalet, som filerna till `Manuell hantering` |
| En dubblett i en mapp i Osorterat som inte är en känd genre | Avgörs direkt och väntar inte på nya genrer (R26 punkt 7) |
| Två likadana låtar med genretaggen House, den äldre i `Osorterat/Skivor/`, som inte är en känd genre, och den yngre i genremappen `Osorterat/Pop/` | Den yngre hamnar i `Sorterat/Pop/`, och den äldre går till `Dubbletter` |

## Requirements *(mandatory)*

### Functional Requirements

**Sortering (US1)**

- **FR-001**: Tjänsten MUST flytta varje ljudfil i Osorterat till
  `Sorterat/<genre>/<artist> - <titel>.<ändelse>` enligt filens taggar.
- **FR-002**: Tjänsten MUST köras automatiskt efter ett schema, så att en ny fil är sorterad
  inom 15 minuter (R1), utom mellan 03:00 och 07:00 svensk tid, då inga körningar görs. En fil
  som läggs i Osorterat mellan 02:45 och 07:00 ligger på rätt plats senast 07:15.
- **FR-002a**: Tjänsten MUST lämna en fil orörd till en senare körning när den enligt Drive har
  skapats eller ändrats de senaste 5 minuterna. Den senaste av de två tiderna gäller. Värdet står i
  konfigurationen.
  Google Drive för datorn skickar med filens egna tider från datorn. En fil som skapades och senast
  ändrades där för mer än 5 minuter sedan väntar därför inte, utan kan sorteras av nästa körning
  (ägarens beslut 2027-01-01). Den skyddas av att tjänsten hoppar över en fil som har ändrats mellan
  genomgången och flytten (R16 punkt 2).
  Väntetiden gäller inte en fil som tjänsten har packat upp ur en zip-fil (FR-003b) i samma
  körning, eftersom den är färdig när den laddas upp. Läggs en sådan fil i Osorterat igen
  väntar den som andra filer.
- **FR-003**: Tjänsten MUST lägga en fil i `Manuell hantering`, aldrig på en gissad plats, när
  filen saknar genre, artist eller titel, inte går att tolka, har en genre som varken finns i
  genrelistan eller är en skapad genre (efter mappningsreglerna i US2, och utom i en genremapp, FR-013a,
  eller när signaturen skapar genren, FR-016a) eller krockar med en befintlig fil på sin plats i
  Sorterat.
- **FR-003e**: Genremappen i Sorterat MUST vara en genre ur genrelistan, skriven som i listan, eller en
  genre som tjänsten har skapat (FR-016a), skriven som mappen.
  En genretagg matchar listan oavsett skiftläge och inledande eller avslutande blanksteg.
  Genrelistan ligger i repot som konfiguration och gäller före de skapade genrerna. En mapp i Sorterat
  som tjänsten inte har märkt som en genre är ingen genre. En genre
  MAY ligga i en undermapp: "Radio/Punk" ger `Sorterat/Radio/Punk/`. Den yttre mappen MAY själv vara
  en genre: "Dance" ger `Sorterat/Dance/`, bredvid undermapparna.
- **FR-003a**: En fil i Osorterat med samma innehåll (MD5) som en fil i Sorterat MUST flyttas
  till mappen `Dubbletter`, också när taggar saknas eller inte går att tolka. Har flera filer i Sorterat
  samma innehåll gäller den som skapades först i Drive, och sedan den med lägst id. Tjänsten tömmer
  aldrig mappen.
- **FR-003b**: Tjänsten MUST packa upp en zip-fil i Osorterat och behandla ljudfilerna i den
  som om de hade lagts i samma mapp som zip-filen (FR-013a). Övriga filer i arkivet och själva zip-filen MUST läggas i
  `Manuell hantering`. En zip-fil som inte går att packa upp läggs orörd i `Manuell hantering`.
- **FR-003c**: En fil som varken är ett ljudformat eller en zip-fil MUST läggas i
  `Manuell hantering` med skälet "inte ett ljudformat".
- **FR-003d**: Tjänsten MUST aldrig flytta eller byta namn på en fil som ligger i Sorterat.
  En fil i Sorterat vars plats inte stämmer med taggarna MUST tas upp i sammanställningen
  för körningen (FR-023). En fil som ligger kvar där tjänsten lade den räknas inte som fel, eftersom
  en genremapp kan ha avgjort genren (FR-013a, R21 punkt 1).
- **FR-004**: Tjänsten MUST aldrig radera eller skriva över en fil (princip VIII).
- **FR-004a**: När en fil med samma namn redan ligger i `Manuell hantering` eller `Dubbletter`
  MUST filen få nästa lediga löpnummer före ändelsen (`natt (2).mp3`, `natt (3).mp3`), och
  revisionsraden MUST ange det nya namnet.
- **FR-005**: En avbruten körning MUST lämna varje fil på exakt ett ställe, och MD5-summan
  MUST vara samma före och efter flytten. En flytt ändrar aldrig filens innehåll; att skriva en
  tagg är ett eget steg (FR-019a).
- **FR-005a**: En flytt MUST behålla filens ändringsdatum i Drive, både till Sorterat,
  `Manuell hantering` och `Dubbletter`.
- **FR-006**: En körning MUST gå att göra om utan att något händer två gånger. En fil som redan
  är sorterad lämnas orörd.
- **FR-007**: Tjänsten MUST bara läsa de fält i Drive och de taggar som sorteringen behöver
  (genre, artist, titel och genreredigerarens signatur, FR-016b). Kommentar, "encoded by" och omslagsbilder används inte (R10 punkt 5).
- **FR-007a**: Har en fil flera ID3v2-taggar MUST den första i filen gälla, och ett fält som saknas eller
  är tomt där MUST hämtas ur nästa (ägarens beslut 2026-12-31, #125). Har taggarna samma version får den
  senare gälla när de säger olika, eftersom biblioteket slår ihop dem (R17 punkt 2).
- **FR-007b**: Har en M4A både `©gen` och `gnre` MUST `©gen` gälla, oavsett ordningen i filen. `gnre` MUST
  bara användas när `©gen` saknas, är tom eller bara har blanksteg (ägarens beslut 2026-12-31, #127).
- **FR-008**: Tjänsten MUST bygga mapp- och filnamn ur taggarna så här: tecknen
  `\ / < > : " ? * |` och styrtecken blir `_`, en inledande eller avslutande punkt blir `_`,
  ett inledande bindestreck blir `_`, och inledande och avslutande blanksteg tas bort. Ett filnamn får vara högst
  255 byte; blir det längre kortas titeln (efter beets förval, benchmark B4).
- **FR-008b**: Sökvägen från och med `Sorterat/`, med genremapp, filnamn och ändelse, MUST
  vara högst 140 tecken, eftersom Rekordbox inte importerar en låt vars hela sökväg på datorn är
  längre än 255 tecken. Är den längre MUST titeln kortas från slutet tills sökvägen är 140 tecken
  eller kortare. Artisten kortas inte och utelämnas aldrig. Ryms ingen titel går filen till
  `Manuell hantering` med skälet `titel saknades`. Taggarna ändras aldrig. Får två låtar samma plats
  gäller regeln för krockar (ägarens beslut 2026-12-30, #116, ändrat 2026-12-31).
- **FR-008a**: Tjänsten MUST aldrig konvertera ljudformat. Filändelsen behålls och skrivs med
  gemener (benchmark B3).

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

- **FR-013**: Tjänsten MUST översätta en genretagg till en genre i genrelistan med
  mappningsregler (till exempel "Deep House → House"). En regel matchar genretaggen oavsett
  skiftläge och blanksteg i början och slutet, som i FR-003e. En regel som pekar på en genre utanför
  listan MUST underkännas när konfigurationen kontrolleras, inte vid en körning.
- **FR-013a**: En fil i en genremapp i Osorterat MUST få genremappens genre, oavsett genretaggen och
  mappningsreglerna, också när genretaggen saknas eller är okänd. En genremapp är en mapp direkt i
  Osorterat med samma namn som en genre i genrelistan, jämfört som i FR-003e. Har genren en undermapp
  gäller hela namnet: `Osorterat/Radio/Punk/`. Alla mappar inne i genremappen följer den. Passar flera
  genrer gäller den djupaste: `Osorterat/Dance/Techno/` ger Dance/Techno, och `Osorterat/Dance/Nytt/`
  ger Dance. Ljudfilerna ur en zip-fil i en genremapp får genremappens genre (FR-003b, #121).
  Mappningsreglerna gäller inte mappnamn. Genrerna som tjänsten har skapat (FR-016a) räknas här som
  genrer i listan. En fil i en genremapp skapar aldrig en genre, inte heller med signatur. Övriga krav gäller som för andra filer, och genretaggen
  ändras inte och skrivs inte heller när den saknas (ägarens beslut 2026-12-30, #117).
- **FR-014**: Filnamnet MUST ha hela artistfältet, också medverkande artister ("feat.", "ft."). Har
  taggen flera artistvärden MUST filnamnet få alla, med kommatecken emellan: "Ture Turbot" och
  "Stig Spigg" ger `Ture Turbot, Stig Spigg - Natt.flac`. Artisten ger ingen egen mapp.
- **FR-015**: När en fil har flera genrer MUST den första avgöra mappen.
- **FR-016**: Genrelistan och reglerna för genrer MUST ligga som data i repot som
  ägaren kan ändra utan att ändra koden. En ändrad regel gäller nya filer och flyttar inte redan
  sorterade filer. Nya genrer kan också skapas utan en ändring i repot (FR-016a).
- **FR-016a**: När en genretagg varken ger en genre genom genrelistan och reglerna eller är en skapad
  genre, MUST tjänsten skapa genren om filen har en giltig signatur (FR-016b), taggen börjar med en
  siffra och filen har artist och titel. Genren byggs ur taggen: siffran tas bort, det första ordet är den
  yttre mappen och resten är undermappen, med stor första bokstav i varje mappnamn och resten små (`House/Hip hop`), och FR-008
  gäller varje del. Finns redan en genre i genrelistan eller en skapad genre med samma namn, när skiftläget
  och skillnaden mellan bindestreck och mellanslag inte räknas, MUST den användas, och ingen ny genre
  skapas. Finns mappen redan, oavsett skiftläge, MUST den användas med sitt skrivsätt. Tjänsten
  MUST märka genremappen i Drive, och bara en märkt mapp är en skapad genre. Genrens namn är mappens
  nuvarande namn. En senare fil matchar en skapad genre när dess tagg ger samma mapp enligt samma
  princip, eller är exakt genrens namn, också utan signatur. Taggen `5 OTHER` MUST gå till
  `Manuell hantering`, också med signatur, utom i en genremapp i Osorterat (FR-013a). Varje körning MUST skapa genrerna ur de signerade låtarna innan andra låtar
  bedöms, så att en osignerad låt i samma körning hittar genren oavsett ordningen. Det gäller också en låt
  i en mapp i Osorterat som har den nya genrens namn. Har Osorterat fler filer än körningen hinner läsa
  MUST körningen ändå sortera låtar, och då gäller ordningen bara de låtar som den har läst. En signerad
  låt som krockar med en fil på sin plats skapar ingen genre. Flera blanksteg i rad i taggen räknas som
  ett när en ny genre skapas eller känns igen och för `5 OTHER`. En provkörning MUST
  visa genren som skulle skapas utan att skapa den (ägarens
  beslut 2027-01-01, #134).
- **FR-016b**: Genreredigeraren MUST signera genretaggen när användaren väljer en genre som inte finns,
  efter att ha visat mappen den ger och fått en bekräftelse. Bekräftelsen MUST tipsa om att ord som hör
  ihop skrivs med bindestreck (`3 HIP-HOP`), eftersom det första ordet blir den yttre mappen.
  Verktyget MUST neka en ny genretagg som inte är siffror, blanksteg och text, och säga hur en ny genre
  skrivs. `5 OTHER` MUST skrivas utan signatur, eftersom den aldrig skapar en genre (ägarens beslut
  2027-01-01). Signaturen är en kontrollsumma av
  genretaggen i ett eget fält i filen, utan hemlig nyckel. Den MUST sluta gälla när genretaggen ändras.
  Byter användaren genre i verktyget MUST den gamla signaturen tas bort, och ångra MUST återställa både
  genretaggen och signaturen. Övriga taggar MUST vara oförändrade (ägarens beslut 2027-01-01, #134).
- **FR-016c**: Genreredigeraren MUST göra det tydligt att en ny genre behöver skapas. Flyttar användaren
  låtar till Osorterat, och någon av dem har en genre som inte finns och saknar giltig signatur, MUST
  verktyget först säga att låten troligen hamnar i `Manuell hantering` och låta användaren skapa genren och
  flytta, flytta ändå eller avbryta. Kan taggen inte bli en genre (FR-016b) MUST verktyget säga det, och då
  går det bara att flytta ändå eller avbryta. Ångra MUST återställa både flytten och signaturen. I
  genrevalet MUST en genre som låten har, men som inte finns, visas som en genre att skapa (ägarens beslut
  2027-01-01, #145).

**Taggar från extern källa (US3)**

- **FR-017**: När genre, artist eller titel saknas MUST tjänsten slå upp filen i en extern
  musikdatabas och skriva de taggar som saknades till filen innan den sorteras. I en genremapp i
  Osorterat slås genren varken upp eller skrivs, eftersom mappen avgör den (FR-013a). Tjänsten MUST
  skicka så lite som möjligt om filen till databasen, helst inga namn. Källan och den juridiska
  bedömningen avgörs i [R14](./research/R14-extern-kalla-for-taggar.md) innan US3 byggs, och
  texten till DJ:arna (`docs/information-till-djs.md`) uppdateras innan US3 driftsätts.
- **FR-017a**: När den externa källan ger flera genrer MUST tjänsten välja den med flest röster
  bland det som källan räknar som genrer (inte fria taggar) och sedan översätta den med
  genrelistan och mappningsreglerna. En genre som inte går att översätta skrivs inte till filen,
  och filen läggs i `Manuell hantering` (benchmark B7).
- **FR-018**: Tjänsten MUST bara komplettera genre, artist eller titel som saknas. En tagg som
  finns ändras aldrig.
- **FR-019**: Tjänsten MUST behålla alla andra taggar i filen oförändrade, särskilt Seratos data:
  GEOB-ramarna `Serato *` i MP3 och AIFF, Vorbis-fälten `SERATO_*` i FLAC, atomerna
  `----:com.serato.dj:*` i M4A och fälten `serato_*` i Ogg (benchmark B1).
- **FR-019a**: Efter att en tagg har skrivits MUST tjänsten läsa filen igen och kontrollera att
  bara de kompletterade fälten har ändrats. Övriga taggar jämförs bytevis före och efter, utan att
  innehållet tolkas, så att FR-007 fortfarande gäller. Annars läggs originalet tillbaka och filen går till
  `Manuell hantering` (benchmark B2, princip VIII).
- **FR-020**: Tjänsten MAY skriva saknade taggar också i filer i Sorterat (filer som en DJ har
  lagt där direkt), men först när ett prov i testmiljön har visat att Seratos cue points finns
  kvar (SC-006).
- **FR-021**: Om den externa källan inte svarar MUST filen ligga kvar i Osorterat och provas
  igen vid nästa körning.

**Provkörning och uppföljning (US4)**

- **FR-022**: Tjänsten MUST gå att provköra, så att den visar var varje fil skulle hamna utan
  att flytta eller ändra något (princip VIII).
- **FR-022a**: Ägaren MUST kunna begränsa en körning och en provkörning till ett högsta antal
  låtar, 1 till 100, som läggs i Sorterat. Låtarna MUST väljas i en slumpmässig ordning som är
  likadan varje gång. Filer som inte går att sortera och som kommer före den sista låten går till
  `Manuell hantering` och räknas inte. Dubbletter som kommer före den går till `Dubbletter` och räknas
  inte heller, utom en låt som väntade på nya genrer, som ligger kvar (R26 punkt 7). Resten av filerna MUST ligga orörda i Osorterat.
- **FR-023**: Tjänsten MUST skriva en sammanställning per körning: antal flyttade filer,
  antal till `Manuell hantering` med skäl, antal dubbletter, antal ändrade taggar och de filer
  i Sorterat som ligger på fel plats enligt taggarna.
- **FR-023a**: Sammanställningen MUST föreslå nya genrer eller mappningsregler: de okända
  genrer som filerna i `Manuell hantering` har, och när US3 finns de genrer som den externa
  källan har gett, med antalet filer för varje.
- **FR-024**: Driftgruppen MUST få ett larm per e-post när en körning misslyckas, till samma
  adress som budgetlarmet. Adressen står i konfigurationen.

### Key Entities

- **Musikfil**: en ljudfil i den delade enheten. Har ett id i Drive, ett namn, en plats (mapp),
  ett innehåll (MD5) och taggar.
- **Taggar**: genre, artist och titel som avgör sorteringen. Övriga taggar (cue points med
  mera) läses inte och lämnas orörda.
- **Sorteringsplats**: platsen som taggarna och en genremapp i Osorterat ger (FR-013a), `<genre>/<artist> - <titel>`.
- **Genrelista**: genrerna som alltid finns, DJ:arnas egen indelning, i
  `config/sortering/genrer.json`.
- **Skapad genre**: en genre utanför genrelistan, som tjänsten har skapat ur en signerad genretagg. Den
  finns som en märkt mapp i Sorterat (FR-016a).
- **Signatur**: genreredigerarens kontrollsumma av genretaggen, som visar att en ny genre är avsiktlig
  (FR-016b).
- **Mappningsregel**: data som säger att en variant av en genre ska ge en
  viss mapp, till exempel "Deep House → House".
- **Körning**: en schemalagd eller manuell genomgång av Osorterat. Kan vara en provkörning.
  Har en sammanställning.
- **Revisionsrad**: en post i revisionsloggen om en flytt, en fil till manuell hantering, en fil
  till Dubbletter eller en ändrad tagg.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 95 % av nya filer med genre, artist och titel som läggs i Osorterat mellan 07:00
  och 02:45 ligger på rätt plats i Sorterat inom 15 minuter. Filer som läggs mellan 02:45 och
  07:00 ligger på rätt plats senast 07:15.
- **SC-002**: Ingen fil raderas, skrivs över eller finns på två ställen, också efter en
  avbruten körning (mäts i tester som avbryter en körning).
- **SC-003**: 100 % av flyttarna och de ändrade taggarna har en rad i revisionsloggen.
- **SC-004**: Det första beståndet på upp till 5 000 filer är sorterat inom ett dygn.
- **SC-005**: Varje genremapp som tjänsten lägger filer i finns i genrelistan eller är en skapad genre, och varje fil som tjänsten har lagt i
  Sorterat ligger direkt i sin genremapp.
- **SC-006**: Cue points finns kvar i Serato för 100 % av filerna där tjänsten har skrivit
  taggar (mäts i testmiljön och vid demon med DJ:s).
- **SC-007**: Driften kostar högst 10 kr per månad (princip VII).

## Assumptions

- Mapparna heter Osorterat, Sorterat, Manuell hantering och Dubbletter och ligger i roten av den delade
  enheten. Namnen ligger i konfigurationen.
- Låtnivån i hierarkin är filen själv (`<artist> - <titel>.<ändelse>`), inte en egen mapp per låt.
- Ljudformaten är de som DJ-programmen spelar: MP3, FLAC, M4A/AAC, AIFF, WAV och Ogg.
- Filer läggs direkt i Osorterat. Undermappar sorteras som om filerna låg direkt i Osorterat,
  utom genremapparna (FR-013a).
- Ägaren hanterar `Manuell hantering` och `Dubbletter` för hand. Tjänsten flyttar aldrig
  något därifrån.
- Volymen är tusentals filer i början och därefter högst 100 per dag (R1).
- Benchmarken mot Serato, Rekordbox, Beets, MusicBrainz Picard och Lexicon DJ (R11) görs i
  `specs/002-sortering/benchmark.md` under specfasen och kan ge nya krav.
- Texten till DJ:arna (`docs/information-till-djs.md`) uppdateras om US3 skickar uppgifter
  till en extern tjänst eller skriver i filerna.
- DJ:arna importerar till Serato och Rekordbox bara från Sorterat, aldrig från Osorterat,
  eftersom filerna flyttas därifrån. Det och rådet att göra Sorterat tillgänglig offline i Drive
  skrivs i README för DJ:arna (benchmark B5 och B10).
- Tjänsten läser och skriver aldrig Seratos eller Rekordbox bibliotek (benchmark B6).
- Genrelistan och reglerna från 2026-12-31 bygger på genretaggarna i alla 721 filer, som ägaren har
  gått igenom. Ägaren kompletterar dem när en körning
  visar fler okända genrer. Att uppdatera
  listan smidigt, till exempel via Discord, utreds i #58. En ny genre kan också skapas med genreredigeraren (FR-016a).
- Taggarna för filtrering (#svenskt, #mashup, decennier med flera) ingår inte. De blir en senare spec.
- Teknik och drift är beslutade i R1 och R13 och beskrivs inte här.
