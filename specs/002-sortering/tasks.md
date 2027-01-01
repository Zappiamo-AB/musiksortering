# Tasks: Sortering av musikfiler i Drive

**Input**: [spec.md](./spec.md), [plan.md](./plan.md) (godkänd, mergad i #69),
[data-model.md](./data-model.md), [contracts/](./contracts/), [research.md](./research.md)
(R14–R22 och R24) och [quickstart.md](./quickstart.md).

**Tester**: krävs (constitution II). `testskrivare` skriver testerna ur specen och visar att de
fallerar innan `implementerare` skriver koden. Ett acceptanstest märks med
`// scenario: 002 usN_sM` på raden ovanför och heter `"usN_sM: …"` (R22 punkt 5).

**Organisation**: en fas per skiva i planens tabell *Vad användarna möter efter varje skiva*
([plan.md](./plan.md), avsnittet med samma namn). En fas är en PR (fas 2 är fem) och ett kort på
boarden, och den är driftsatt till test och prod när den är mergad. Faserna byggs i ordning.

Uppgifts-id tas med `python3 scripts/uppgifter.py nasta`. CI bockar av efter merge.

## Format: `[ID] [P?] [Story] Beskrivning`

- **[P]**: kan göras parallellt (olika filer, inga beroenden på oavslutade uppgifter)
- **[Story]**: vilken user story uppgiften hör till (US1–US4 i [spec.md](./spec.md))
- **(huvudagenten)**: uppgifter som huvudagenten gör själv: styrande dokument, `docs/`,
  infrastruktur som kod efter ägarens ja (CLAUDE.md, *Huvudagent och subagenter*) och steg i
  molnet. Övriga uppgifter gör subagenterna.

Scenarierna pekas ut med rad i `spec.md`: US1 s1 :32, s2 :36, s3 :39, s4 :44, s5 :47, s6 :49,
s7 :53, s8 :56, s9 :60, s10 :63, s11 :65, s12 :67. US2 s1 :89, s2 :91, s3 :94, s4 :96, s5 :99.
US3 s1–s5 :122–133. US4 s1 :151, s2 :153, s3 :156, s4 :159.

---

## Phase 1: Skiva 0, jobbet genom kedjan

**Mål**: ett jobb som inte gör något är driftsatt till test och prod genom CI-kedjan, och
röktestet går igenom (constitution VI, R22 punkt 7–8). DJ:arna märker inget.

**Förutsätter**: uppstartslapparna #15 (drift utan nyckelfiler), #16 (CI-driftsättning och
OIDC) och #17 (testmiljö och röktest). Deras egna uppgifter skrivs i
`specs/001-arbetssatt/tasks.md` när de påbörjas (CLAUDE.md, *Projektet*). Den här fasen är
jobbets del av kedjan.

**Två PR:er** (ägarens beslut 2026-12-28, undantag från en PR per fas): PR A har T059, T060,
T062, T063, T066, T152 och T153 och mergas när #16 är klar, eftersom kedjan då är provad med en
tom ändring (constitution VI) och PR A inte ändrar `infra/`. PR B har T061, T064, T065, T067
och T164 och väntar på #17. T163 kräver ett driftsatt jobb och görs efter mergen av PR B, i en
egen liten PR som stänger fasen (2026-12-29, R23). PR B har också T165 (R24).

**Klart när**: `make check` är grön, jobbet finns i båda miljöerna utan schema och avslutas med
kod 0, röktestet är grönt i testmiljön, #15–#17 är stängda och nya begrepp står i
`docs/doman/ordlista.md` (constitution IV).

- [X] T059 [P] Prov i `tests/unit/` som visar att `make typkontroll` fäller syntax som inte går
      att ta bort (ett `enum`) och godtar en import med ändelsen `.ts` (R22 punkt 3)
- [X] T060 [P] Prov i `tests/e2e/jobb.test.ts`: `node src/ingangar/jobb.ts` avslutas med kod 0
      och skriver driftposterna för start och slut i formatet i `contracts/revisionslogg.md`,
      avsnitten *Gemensamma fält* och *Driftposter*, också med `--prov`. Integrationstest i
      `tests/integration/sortering/logg.test.ts` för driftposterna i adaptern `logg.ts`
- [X] T061 [P] Prov i `tests/infra/sortering/` med `tofu test` och mockad provider: jobbets
      region, resurser och tidsgräns (R15 punkt 2 och 3), att jobbet kör som tjänstekontot
      från #15 (T139, R14 punkt 1), skyddet mot borttagning (R24 punkt 3),
      miljövariablerna i `contracts/konfiguration.md:70-80` från variabler där ett tomt värde
      underkänns (R24 punkt 4), inget schema i testmiljön (R15 punkt 1) och att git
      ignorerar miljöns filer under `infra/sortering/` (R13 punkt 6). Prov i `tests/infra/ci/`:
      registret i `europe-north2` med gallringen och utan skanning, API:erna och rollerna med
      `logging.viewer` bara i test (R24 punkt 1, 2 och 7). Proven är röda innan T064
- [X] T062 `tsconfig.json` med `erasableSyntaxOnly` och `allowImportingTsExtensions`
      (R22 punkt 3, plan.md, *Ändringar i verktygen*)
- [X] T063 `src/ingangar/jobb.ts` som bara skriver driftposterna genom
      `src/sortering/adaptrar/logg.ts` (`plan.md`, *Source Code*) och avslutas med kod 0, och
      `Dockerfile` enligt R22 punkt 4 (`contracts/jobbet.md:5-7`)
- [X] T064 Jobbet i rotmodulen `infra/sortering/`, som T140 skapade med tjänstekontot, låsta
      versioner och exempelfilerna, och registret, API:erna och rollerna i `infra/ci/`
      (R19 punkt 5, R14 punkt 1, R24 punkt 1–4 och 7) (huvudagenten)
- [X] T065 Driftsättningen i `.github/workflows/`: containern byggs och läggs i registret,
      `tofu apply` för test och sedan prod efter merge med OIDC från #16, och röktestet från #17
      startar också jobbet och kräver slutkod 0 och driftposterna
      (R22 punkt 4 och 7, R23 punkt 1, R24 punkt 5, 6 och 8). Proven skrivs först: bygget utan
      `id-token: write`, taggen (samma innehåll ger samma tagg, en ändring i någon fil som
      `Dockerfile` kopierar ger en ny, och en befintlig tagg laddas inte upp igen) och
      röktestets nya steg mot en falsk Cloud Run och Cloud Logging
- [X] T066 Platshållarna `[PROJEKT: …]` i `.claude/skills/acceptanstester/SKILL.md` och
      `.claude/skills/lager-och-kontexter/SKILL.md` ifyllda med R22 punkt 5 och
      `docs/doman/kontextkarta.md` (plan.md, *Ändringar i verktygen*). Rör `.claude/` och förgranskas
      (huvudagenten)
- [X] T163 Provet av Drive-scopet i Cloud Run, en gång i testmiljön efter ägarens ja, loggat i
      `docs/drift.md`: om en token inne i det driftsatta jobbet kan få scopet för Drive
      (R14 *Inte kontrollerat* i 001-arbetssatt). Görs efter mergen av PR B och före fas 2. Raden
      "Röktest i testmiljön genom hela kedjan" i `docs/uppstartschecklista.md` bockas av när
      röktestet har kört jobbet (R23 punkt 1). I samma PR loggas en körning av jobbet i prod med
      slutkod 0, efter ägarens ja (R24 punkt 9) (huvudagenten)
- [X] T165 Engångsstegen före mergen av PR B, efter ägarens ja, i `docs/drift.md` med datum och
      vem, utan id: `tofu apply` för `infra/ci/` i test och sedan prod, och miljöhemligheten
      `DELAD_ENHET` i `prod` (R24 punkt 10) (huvudagenten)
- [X] T164 `contracts/konfiguration.md:70` och R20 punkt 4 rättade: i CI kommer jobbets
      miljövärden från miljöhemligheter, inte från ignorerade filer (R15 punkt 6 i
      001-arbetssatt). Görs före T061 (huvudagenten)
- [X] T067 Engångsstegen för testmiljöns delade enhet i `docs/drift.md`: mapparna i
      `contracts/jobbet.md:27-41`, med datum och vem, utan id, och utfallet av röktestets första
      körning från #17 (R23 punkt 9) (plan.md, *Ändringar i verktygen*) (huvudagenten)
- [X] T152 Ett steg i `.github/workflows/ci.yml` som bygger containern ur `Dockerfile` och kör
      den, och fallerar om slutkoden inte är 0. Inget publiceras och jobbet har bara läsrätt.
      Prov i `tests/unit/` skrivs först: basbilden är låst med digest, `npm ci --omit=dev`,
      kommandot i `contracts/jobbet.md`, användaren utan root, och CI-steget utan inloggning och
      publicering (R22 punkt 4, ägarens beslut 2026-12-28). `.github/dependabot.yml` bevakar
      basbilden (`docker`) med samma väntetid och spärr för huvudversioner som de andra, med prov
      (förgranskningen av #83)
- [X] T153 `make e2e` i `.github/workflows/ci.yml`, före steget med måtten så att täckningen för
      e2e kommer med, med prov i `tests/unit/` skrivet först, och den första baslinjen
      `config/tackning-baslinje.json` med `make tackningsbaslinje`, motiverad i PR:en
      (R8, R22 punkt 5, ägarens beslut 2026-12-28). Kontexten `sortering` läggs i
      `config/arkitektur-baslinje.json` med `make arkitekturbaslinje`. T060 kör jobbet i en egen
      process, som täckningen inte mäter, så e2e visar 0 % tills T078 kör ingången i testet

---

## Phase 2: Skiva 1, spårljus (US1, US2 och US4) 🎯 MVP

**Mål**: filer med fullständiga taggar och en genre i listan hamnar i Sorterat inom en kvart,
annat i `Manuell hantering`, varje flytt får revisionsrader, ägaren kan provköra och
driftgruppen får ett larm när en körning misslyckas (plan.md, skiva 1).

**Scenarier**: US1 s1–s7, s10–s12, US2 s2 och s8, US4 s1 och s4. Tills fas 3 går en fil med samma
innehåll och samma taggar som en sorterad fil till `Manuell hantering` som en krock. Tills fas 4
ligger en zip-fil kvar i Osorterat och räknas i `vantar` (ägarens beslut 2026-12-29), och tills
fas 5 delas genren inte.

**Ägarens beslut 2026-12-27** (analysen, fynd F1): artistmappen är huvudartisten, texten före
` feat. ` eller ` ft. ` (FR-014, R17 punkt 5), redan i den här fasen, så att inga mappar med
medverkande artister uppstår i Sorterat före fas 5. Föreslår en senare fas en annan sortering
tas diskussionen då. **Ersatt 2026-12-31**: artistmapparna tas bort i hela Sorterat före T104
(T201–T203, `spec.md`, *Clarifications*).

**Sammanställningen** har i den här fasen fälten `flyttade`, `vantar`, `kvar`, `utfall` och
`fel` (`contracts/revisionslogg.md:53-68`). Skälen per fil står i revisionsraderna. Fälten
`dubbletter`, `forslag`, `manuell` och `sorterat` kommer i fas 3, 5 och 6.

**Oberoende test**: påhittade filer i testmiljöns Osorterat, en körning, platserna och
revisionsraderna kontrolleras (`spec.md:27-28`, `quickstart.md:30-47`).

**Klart när**: `make check` och `make e2e` är gröna, kravmatrisen visar ett test per scenario
ovan, röktestet är grönt, prods kontroller i `quickstart.md:49-56` (steg 1–4) är gjorda och nya
begrepp står i `docs/doman/ordlista.md`.

**Tretton PR:er** (ägarens beslut 2026-12-29, B2 och D3 tillagda och D delad i D1 och D2 2026-12-30, D4–D7 tillagda 2026-12-31, E delad i E1 och E2 2027-01-01), i den här ordningen, så att inget läge före T104 kan
sortera riktiga filer i prod, utom i en begränsad körning som ägaren startar (D3, ägarens beslut 2026-12-30):

| PR | Uppgifter | Läget i prod efter mergen |
|----|-----------|---------------------------|
| A. Underlaget | T096 | Oförändrat |
| B. Provkörningen (US4 s1) | T068, T070–T074, T079, T083–T088, T091, T092, T097 | `--prov` läser Drive. Koden har inget anrop som ändrar Drive, och utan `--prov` skriver jobbet bara driftposter. Efter mergen kontrolleras flytten av taggen `aktuell` (R24), och ägaren provkör i prod |
| B2. Farten och genrereglerna | T167–T170 | `--prov` går igenom hela Osorterat och använder genrereglerna. Fortfarande inget anrop som ändrar Drive |
| C. Schemat, loggen och larmet | T080, T081, T099–T101, T172 | Schemat finns och är pausat. Jobbet skriver fortfarande bara driftposter |
| D1. Spärren och byggdelarna | T177, T069, T076, T077, T090, T093, T171, T102 | Utan `--prov` stannar jobbet på spärren, och ingen kod som flyttar filer är inkopplad. Efter mergen provas spärren i prod med en körning utan `--prov` |
| D2. Körningen | T075, T078, T082, T089, T094, T095, T133, T134, T185 | Koden kan sortera, men spärren är av och schemat är pausat |
| D3. Den begränsade körningen (#109) | T191, T194–T196 | `SORTERING` är `begransad`: ägaren kan sortera högst 100 låtar per körning för hand. Schemat är pausat |
| D4. Den nya strukturen (#121) | T201–T203 | Sorterat får två genrenivåer och inga artistmappar. `SORTERING` är fortfarande `begransad`, och schemat är pausat |
| D5. Genren Radio/Pop svenskt | T204 | De svenska poplåtarna får en egen mapp bredvid Radio/Pop. `SORTERING` är fortfarande `begransad`, och schemat är pausat |
| D6. Flera ID3-taggar (#125) | T205, T206 | En fil med två ID3v2-taggar läses rätt. `SORTERING` är fortfarande `begransad`, och schemat är pausat |
| D7. Två genrefält i M4A (#127) | T207, T208 | En M4A med både `©gen` och `gnre` får genren ur `©gen`. `SORTERING` är fortfarande `begransad`, och schemat är pausat |
| E1. Mätningarna före starten | T098, T103, T135, T166 | Oförändrat. Bara dokumentation |
| E2. Starten | T104 | Schemat startar och spärren släpper med mergen. T104 loggas efteråt |

PR B bygger de delar av T069, T075–T077, T089, T090 och T094 som provkörningen behöver, och
konfigurationens kontroll i `make check` ur T095, som T083 prövar. Uppgifterna
blir klara i PR D1 och D2. Porten `Drive` ur T089 skrivs i D1, eftersom T090 uppfyller den, utan metoden
som laddar upp: den kommer i fas 4. T193 görs i en egen PR efter D2.

T184 går i en egen liten PR före D2. Den ändrar bara genrereglerna, så läget i prod är oförändrat.

### Beroenden för fasen

- [X] T068 [US1] `@googleapis/drive` 28.0.0, `music-metadata` 13.9.0 och `@tokenizer/range`
      1.0.1 i `package.json` och `package-lock.json` (`plan.md:24-26`, R17 *Nya beroenden*)

### Tester för fasen (skrivs först och ska fallera)

- [X] T069 [P] [US1] Hjälpen i `tests/hjalp/`: påhittade ljudfiler (tystnad med taggar) för
      ljudformaten i `spec.md`, avsnittet *Assumptions*, en fil med ID3v1 och ID3v2 som säger olika, och en Drive i
      minnet som uppfyller porten `Drive` i `docs/doman/kontextkarta.md` och kan kasta ett fel
      vid ett valt anrop (R22 punkt 5)
- [X] T070 [P] [US1] Enhetstester i `tests/unit/sortering/doman/` för värdeobjekten:
      `data-model.md` `Taggar.genrer`, `Taggar.artister` och `Taggar.titel` (formatets egen tagg,
      R17 punkt 2; delningen på `;` prövas i fas 5), `Genre.namn` (R17 punkt 6),
      `Huvudartist.namn` (R17 punkt 5), `Filnamn.namn` och `Filnamn.andelse` (R17 punkt 7 och 8),
      `Sorteringsplats.genre`,
      `Sorteringsplats.artistmapp`, `Sorteringsplats.filnamn` och nyckeln, och `Skal.typ` och
      `Skal.text` (`contracts/revisionslogg.md:32-45`)
- [X] T071 [P] [US1] Enhetstester för `besluta` i `tests/unit/sortering/doman/`: besluten
      `Vanta`, `inte ett ljudformat`, `går inte att tolka`, `<fält> saknades`, `okänd genre`,
      `krock` och `Flytta` i ordningen i `data-model.md`, avsnittet *Beslut*, och att en zip-fil
      ger `Vanta` tills fas 4. `Dubblett` och övriga beslut om zip prövas i fas 3 och 4
- [X] T072 [P] [US1] Enhetstester för `data-model.md` `Index` (platser och upptagna namn),
      ordningen efter `createdTime` och id med indexet uppdaterat efter varje beslut
      (R15 punkt 5) och löpnumret i `Manuell hantering` (FR-004a)
- [X] T073 [P] [US1] Enhetstester för konfigurationens kontroll (R20 punkt 3): fälten och
      reglerna i `contracts/konfiguration.md:17-21` och `:63-68`, en regel som pekar på en genre
      utanför listan och ett okänt fält
- [X] T074 [P] [US1] Test märkt `// scenario: 002 us1_s12` för domänens funktion för nästa
      körning ur `schema` i `config/sortering/installningar.json` (`plan.md:135-142`,
      R15 punkt 1), också över en övergång till och från sommartid
- [X] T075 [P] [US1] Enhetstester i `tests/unit/sortering/tillampning/` för körningen med falska
      portar: kontrollen före och efter flytten (R16 punkt 2), också av ändringsdatumet (FR-005a)
      och för ett Google-dokument utan MD5, revisionsraderna `paborjad` och
      `klar` (R16 punkt 5), tidsbudgeten (R15 punkt 3), en annan pågående körning (R15 punkt 4),
      fel från Drive (R16 punkt 6), mappar som saknas eller finns två gånger (R20 punkt 5) och
      slutkoderna i `contracts/jobbet.md:20-25`
- [X] T076 [P] [US1] Prov i `tests/unit/sortering/tillampning/` att porten `Drive` och porten
      `DriveLasbar` saknar metoder som raderar, lägger i papperskorgen eller skriver över
      (R16 punkt 3), och att provkörningen bara får `DriveLasbar` (R19 punkt 3)
- [X] T077 [P] [US1] Integrationstester i `tests/integration/sortering/`: taggadaptern läser
      byteintervall och lämnar bara tre fält ur de påhittade filerna (R17 punkt 1–3, FR-007),
      Drive-adaptern med en falsk klient läser bara fälten i R16 punkt 7, flyttar med ett anrop
      med märkningen och det gamla ändringsdatumet (R16 punkt 1 och 4, FR-005a) och gör om enligt R16 punkt 6, loggadaptern skriver
      raderna i `contracts/revisionslogg.md`, och konfigurationsadaptern läser
      `config/sortering/`. Adaptern för pågående körningar frågar Cloud Run med en falsk klient och
      räknar inte den egna körningen (R15 punkt 4)
- [X] T078 [P] [US1] Acceptanstester i `tests/e2e/sortering/` genom ingången med Drive i minnet:
      us1_s1, us1_s2, us1_s3, us1_s4, us1_s5, us1_s6, us1_s7, us1_s10 och us1_s11, och två filer
      med samma taggar i samma körning följt av en omkörning (`quickstart.md:26`), och filer i en
      undermapp till Osorterat som sorteras medan mappen ligger kvar (R15 punkt 6). Testet i T060
      tas bort, eftersom jobbet inte längre bara skriver driftposter. Varje test
      skriver sammanställningen och revisionsraderna som bevis (R22 punkt 6)
- [X] T079 [P] [US4] Acceptanstest us4_s1 i `tests/e2e/sortering/`: `--prov` enligt
      `contracts/jobbet.md:9-12`, inget anrop som ändrar Drive och bara rader med `paborjad` och
      `prov: true`
- [X] T133 [P] [US4] Acceptanstest us4_s4 i `tests/e2e/sortering/` för jobbets del av larmet:
      en körning där Drive inte svarar efter omförsöken avslutas med kod 1 och en sammanställning
      med `utfall` `avbruten` och `fel` (`contracts/jobbet.md:20-25`, R19 punkt 4). Policyn
      prövas i T081
- [X] T134 [P] [US2] Acceptanstest us2_s2 i `tests/e2e/sortering/` (ägarens beslut ovan)
- [X] T080 [P] [US1] Prov i `tests/infra/sortering/`: schemat i prod med cron-uttrycket byggt ur
      `config/sortering/installningar.json` (`plan.md:135-142`) och pausat, och att test inte
      har något schema. I `tests/infra/ci/`: revisionsbucketen och sinken (R19 punkt 1, FR-012),
      behörigheterna i `contracts/jobbet.md`, avsnittet *Behörigheter*, och CI:s nya roller och
      API:er (R24 punkt 1, 2 och 11). Proven är röda innan T100
- [X] T081 [P] [US4] Prov i `tests/infra/sortering/`: larmpolicyn i test och prod på måttet i R19
      punkt 4, med etiketten `result` lika med `failed`, till mejlkanalen i miljöhemligheten
      `LARMKANAL` (R24 punkt 11). Provet är rött innan T101
- [X] T082 [P] [US1] Röktestet i `tests/rok/` utbyggt (R23 punkt 1): en påhittad fil i testmiljöns
      Osorterat, en körning, platsen och revisionsraden, med beviset som artefakt
      (`quickstart.md:35-36`). Väntetiden i FR-002a, titeln och beviset enligt R24 punkt 12
- [X] T193 [US1] Röktestet väntar 60 sekunder efter uppladdningen innan det startar den första
      körningen, inom samma gränser (R24 punkt 12) (beror på T082)
- [X] T083 [P] [US1] Prov i `tests/unit/` att `make check` blir röd när
      `config/sortering/genrer.json` har en regel som pekar på en genre utanför listan
      (R20 punkt 3)

### Implementation för fasen

- [X] T084 [P] [US1] `config/sortering/genrer.json` med de fem genrerna och utan regler och
      `config/sortering/installningar.json` enligt `contracts/konfiguration.md:6-68`, och
      Prettiers formatkontroll omfattar dem (plan.md, *Ändringar i verktygen*). `Dockerfile` kopierar
      `config/sortering/` till containern (R22 punkt 4), och en `.dockerignore` utesluter allt
      utom det som `Dockerfile` kopierar, med prov (agentgranskningen av #83).
      `scripts/containertagg.py` räknar med katalogen (R24 punkt 6)
- [X] T085 [P] [US1] Värdeobjekten i `src/sortering/doman/`: `data-model.md` `Taggar.genrer`,
      `Taggar.artister`, `Taggar.titel`, `Genre.namn`, `Huvudartist.namn`, `Filnamn.namn`,
      `Filnamn.andelse`, `Sorteringsplats.genre`, `Sorteringsplats.artistmapp`,
      `Sorteringsplats.filnamn`, `Skal.typ` och `Skal.text`. Artistreglerna i
      `Sorteringsplats.artistmapp` kommer i fas 5
- [X] T086 [US1] `besluta`, `data-model.md` `Index` och ordningen i `src/sortering/doman/`
      (`data-model.md`, avsnitten *Entiteter* och *Beslut*, R15 punkt 5, FR-004a) (beror på T085)
- [X] T087 [P] [US1] Konfigurationens kontroll och funktionen för nästa körning i
      `src/sortering/doman/` (R20 punkt 3, R15 punkt 1)
- [X] T088 [US4] `data-model.md` `Sammanstallning` med fälten för den här fasen i
      `src/sortering/doman/` (`contracts/revisionslogg.md:53-68`)
- [X] T089 [US1] Portarna och körningen i `src/sortering/tillampning/` och den publicerade
      modulen `src/sortering/index.ts`, med `data-model.md` `Korning.id`, `Korning.start`,
      `Korning.prov` och `Korning.tidsbudget` (R15 punkt 3–6, R16 punkt 2, 5 och 6, R19 punkt 3,
      R20 punkt 5) (beror på T086–T088)
- [X] T090 [P] [US1] `src/sortering/adaptrar/drive.ts` med båda portarna, som ger
      `data-model.md` `Musikfil.id`, `Musikfil.namn`, `Musikfil.mimeTyp`, `Musikfil.foralder`,
      `Musikfil.md5`, `Musikfil.storlek`, `Musikfil.skapad`, `Musikfil.andrad` och
      `Musikfil.markning` (R16 punkt 1, 3, 4, 6 och 7)
- [X] T091 [P] [US1] `src/sortering/adaptrar/taggar.ts` (R17 punkt 1–3 och 8)
- [X] T092 [P] [US1] `src/sortering/adaptrar/logg.ts` (utökar den från T063), `klocka.ts` och
      `konfiguration.ts`
      (`contracts/revisionslogg.md`, R20 punkt 1)
- [X] T093 [P] [US1] `src/sortering/adaptrar/korningar.ts` (R15 punkt 4)
- [X] T185 [US1] Omförsöken av ändringar i `src/sortering/adaptrar/drive.ts`: filen läses innan en
      flytt görs om, och en ny mapp får ett förhämtat id (R16 punkt 6). Tester i
      `tests/integration/sortering/` först
- [X] T094 [US1] Kompositionsroten `src/ingangar/jobb.ts` med `--prov` och slutkoderna
      (`contracts/jobbet.md:5-25`) (beror på T089–T093 och T185). CI-steget som kör containern (T152) får
      körningarna i R22 punkt 4, som går att göra utan Drive
- [X] T095 [US1] `Makefile`: `make check` kör konfigurationens kontroll (R20 punkt 3), `make
      sammanstallning MILJO=…` (R19 punkt 2), och CI sparar acceptanstesternas bevis som
      artefakt (R22 punkt 6, plan.md, *Ändringar i verktygen*)

### Molnet, dokumentationen och prod

- [X] T096 [US4] Kontrollerat i testmiljön och skrivet i R16 och R19: etikettvärdena för
      `result` (R19 *Inte kontrollerat*) och de tre punkterna i R16 *Inte kontrollerat*
      (huvudagenten)
- [X] T097 [US1] Det som R17 *Inte kontrollerat* tar upp, skrivet i R17 med vad T077 visade
      (huvudagenten)
- [X] T099 [US1] Engångsstegen för prod i `docs/drift.md`: mapparna, README i Drive (avsnitt 5)
      och schemat pausat (`quickstart.md:51-53`) (huvudagenten)
- [X] T100 [US1] Schemat i `infra/sortering/` (R15 punkt 1, 7 och 9), med en variabel för miljön i
      modulen och i `driftsatt.yml`. Revisionsbucketen och sinken (R19 punkt 1), testmiljöns
      mejlkanal, kontot `sortering-schema`, tjänstekontots behörighet, och rollerna och API:erna
      som CI behöver för schemat och larmpolicyn (T101), i `infra/ci/`, som ägaren kör före
      mergen, eftersom CI inte får ändra IAM (R24 punkt 1, 2 och 11). Schemat är pausat i prod (huvudagenten)
- [X] T101 [US4] Larmpolicyn i `infra/sortering/` i test och prod (R19 punkt 4), med mejlkanalen ur
      miljöhemligheten `LARMKANAL` (R24 punkt 11) (huvudagenten)
- [X] T102 [US4] Larmet provat i testmiljön med en körning som misslyckas och ett mottaget mejl
      (FR-024, constitution VII), med datum i `docs/drift.md` (huvudagenten)
- [X] T103 [US1] Körtiden mätt i testmiljön, med snittet mot gränserna i R15 *Kostnad*, och
      resultatet i R15 (huvudagenten)
- [X] T135 [US1] Antalet filer per körning mätt i testmiljön med påhittade filer, tiden för
      5 000 filer räknad fram mot SC-004 (`spec.md`, SC-004, R15 punkt 3) och resultatet i R15
      (huvudagenten)
- [X] T098 [US1] Kontrollerat menyvalet för offline i Google Drive för datorn på en Mac och
      texten i `docs/information-till-djs.md` justerad efter det (plan.md, *Ändringar i verktygen*)
      (huvudagenten)
- [X] T166 [US1] Kontrollerat i testmiljön vilken `createdTime` och `modifiedTime` en fil med
      gammalt datum får när den läggs i Osorterat med Google Drive för datorn, och utfallet i R16
      (FR-002a, R15 punkt 8). Görs före T104 (huvudagenten)
- [X] T191 [US1] Mätt i testmiljön hur länge en flyttad fil och en ny mapp saknas i Drives listning, och
      utfallet i R16, med ett förslag om marginalen mellan två körningar inte räcker (R15 punkt 3 och 5).
      Görs före T104 och #109 (huvudagenten)
- [X] T167 [US1] Röda tester för läsningen av taggarna: högst 16 filer samtidigt, besluten i ordning,
      samma tid för läsningen och beslutet, ett fel från Drive och tidsbudgeten (R15 punkt 3), och
      antalet anrop per fil (R17)
- [X] T168 [US2] Röda tester för genrereglerna och undermapparna i `Genre.namn` och deras kontroll
      (`contracts/konfiguration.md`, avsnittet *genrer.json*, FR-003e, FR-013)
- [X] T169 [US1] Läsningen och genrereglerna i `src/sortering/` (beror på T167 och T168)
- [X] T170 [US2] Ägarens genrer och regler i `config/sortering/genrer.json` (beror på T169). De
      kompletteras i T118 efter nästa provkörning i prod
- [X] T172 [US2] Ägarens genrer och regler efter den andra provkörningen i prod, i
      `config/sortering/genrer.json` (`spec.md`, *Clarifications*, FR-003e, FR-013) (beror på T170)
- [X] T184 [US2] Ägarens regler för taggarna `Latin` och `Breakbeat`, i
      `config/sortering/genrer.json` (`spec.md`, *Clarifications*, FR-003e, FR-013) (beror på T172)
- [X] T171 [US1] Läsningarna som pågår när körningen slutar avbryts, så att omförsöken i dem inte
      håller jobbet igång förbi tidsgränsen eller skriver driftposter efter `slut` (R15 punkt 3).
      Tester först
- [X] T177 [US1] Spärren mot sortering i prod före T104: miljövariabeln `SORTERING` i jobbet och i
      `infra/sortering/`, med ett värde i koden som styr både den och `paused` (R15 punkt 10,
      `contracts/jobbet.md`, *Slutkoder*, `contracts/konfiguration.md`, *Miljövariabler på jobbet*).
      CI-steget som kör containern (T152) sätter variabeln. Tester först
- [X] T194 [US4] Röda tester för den begränsade körningen: us4_s5 och us4_s6 i `tests/e2e/`, ordningen,
      vad som räknas och `kvar`, tabellen över `SORTERING` och ogiltiga antal (FR-022a, R15 punkt 11,
      `contracts/jobbet.md`), och provet av värdet i `infra/sortering/`
- [X] T195 [US4] Argumentet `--hogst` i `src/sortering/` och `src/ingangar/jobb.ts` (R15 punkt 11)
      (beror på T194)
- [X] T196 [US4] `SORTERING` är `begransad` i prod tills T104, i `infra/sortering/main.tf` (R15 punkt 10)
      (beror på T194) (huvudagenten)
- [X] T197 [US1] Röda tester för sökvägens längd i `tests/unit/sortering/doman/` och ett prov genom ingången
      i `tests/e2e/`: gränsen 140, utan artist, kortad titel, ingen titel ryms och en krock (FR-008b, #116)
- [X] T198 [US1] Sökvägens längd i `src/sortering/doman/` (FR-008b, R17 punkt 7, #116) (beror på T197)
- [X] T199 [US2] Röda tester för genremapparna i Osorterat: us2_s6 och us2_s7 i `tests/e2e/`, och reglerna i
      FR-013a och tabellen i *Clarifications* i `tests/unit/sortering/doman/` (FR-013a, R17 punkt 6, #117)
- [X] T200 [US2] Genremapparna i `src/sortering/` (FR-013a, R17 punkt 6, #117) (beror på T199)
- [X] T201 [US2] Röda tester för den nya strukturen i Sorterat: us2_s8 i `tests/e2e/`, platsen utan
      artistmapp, titeln som kortas i stället för att artisten utelämnas, den yttre mappen som själv är en
      genre och den djupaste genremappen (`spec.md`, FR-001, FR-003e, FR-008b, FR-013a och FR-014, R17
      punkt 5–7, `contracts/konfiguration.md`). Befintliga tester följer beteendet. Acceptanstesterna får
      en egen genrelista (R20 punkt 3), och röktestet genretaggen i R24 punkt 12
- [X] T202 [US2] Den nya strukturen i `src/sortering/` (`data-model.md` `Filnamn.namn`,
      `Sorteringsplats.genre`, `Sorteringsplats.filnamn` och nyckeln), och konfigurationen som en port in i
      `src/ingangar/jobb.ts` (R20 punkt 3) (beror på T201)
- [X] T203 [US2] Ägarens genrer och regler från 2026-12-31 i `config/sortering/genrer.json` (`spec.md`,
      *Clarifications*, FR-003e, FR-013) (beror på T202)
- [X] T204 [US2] Genren Radio/Pop svenskt och regeln för `2 RADIO POP SVENSKT` i
      `config/sortering/genrer.json` (`spec.md`, *Clarifications*, FR-003e, FR-013) (beror på T203)
- [X] T205 [US1] Röda tester för flera ID3v2-taggar i samma fil: `forstaVardena` i `tests/unit/sortering/doman/`
      och läsningen av påhittade MP3-filer i `tests/integration/sortering/` (FR-007a, R17 punkt 2, #125)
- [X] T206 [US1] Den första ID3v2-taggen gäller och luckorna fylls ur nästa, i `src/sortering/`
      (`data-model.md` `Taggar.genrer`, `Taggar.artister` och `Taggar.titel`, FR-007a, R17 punkt 2, #125) (beror på T205)
- [X] T207 [US1] Röda tester för en M4A med både `©gen` och `gnre`, i båda ordningarna och med tom `©gen`: läsningen
      av påhittade filer i `tests/integration/sortering/`, med hjälpen i `tests/hjalp/` (FR-007b, R17 punkt 2, #127)
- [X] T208 [US1] `©gen` gäller före `gnre` i `src/sortering/` (`data-model.md` `Taggar.genrer`, FR-007b, R17
      punkt 2, #127) (beror på T207)
- [X] T104 [US1] Prods kontroller i `quickstart.md:49-56` steg 1–4 gjorda med ägaren, och
      schemat startat (huvudagenten)

---

## Phase 3: Skiva 2, dubbletter (US1 s8)

**Mål**: en fil med samma innehåll som en fil i Sorterat går till `Dubbletter`
(FR-003a, plan.md skiva 2).

**Klart när**: `make check` och `make e2e` är gröna, us1_s8 finns i kravmatrisen och nya begrepp
står i `docs/doman/ordlista.md`.

- [X] T105 [P] [US1] Enhetstester för beslutet `Dubblett` på sin plats i `data-model.md`, avsnittet *Beslut*,
      `data-model.md` `Index` med MD5 i Sorterat och löpnumret i `Dubbletter` (FR-004a)
- [X] T106 [P] [US1] Acceptanstest us1_s8, och att samma innehåll och samma taggar nu ger en
      dubblett och inte en krock
- [X] T107 [US1] `Dubblett` i `besluta` och MD5 i indexet i `src/sortering/doman/`, och fältet
      `dubbletter` i sammanställningen (`contracts/revisionslogg.md:67`)
- [X] T108 [US1] Körningen genomför `Dubblett` med revisionsraden `dubblett` och `dubblettAv`
      (`contracts/revisionslogg.md:21-29`) i `src/sortering/tillampning/`. Genomgången ger indexet MD5,
      och en dubblett skjuts aldrig upp (R26 punkt 7)

---

## Phase 4: Skiva 3, zip-filer (US1 s9) och demo av US1

**Mål**: zip-filer i Osorterat packas upp och ljudfilerna sorteras (FR-003b, R18). Därefter
demo av US1 med DJ:s (constitution I).

**Klart när**: `make check` och `make e2e` är gröna, us1_s9 finns i kravmatrisen, nya begrepp
står i `docs/doman/ordlista.md` och demon är gjord.

- [ ] T109 [US1] `yauzl` 3.4.0 och `@types/yauzl` 3.4.0 i `package.json` och
      `package-lock.json` (R18 *Nytt beroende*)
- [ ] T110 [P] [US1] Hjälpen i `tests/hjalp/`: påhittade zip-arkiv med två ljudfiler och en
      bild, med en zip i zip, med krypterade poster, trasiga, med fel kontrollsumma i en post och
      över gränserna i R18 punkt 6 (med lägre gränser i testets konfiguration)
- [ ] T111 [P] [US1] Enhetstester för besluten `PackaUpp` och `zip i zip` och undantaget från
      väntetiden för filer som körningen själv har laddat upp (`data-model.md`, avsnittet *Beslut*,
      R18 punkt 3 och 4)
- [ ] T112 [P] [US1] Integrationstester för zipadaptern med byteintervall (R18 punkt 1 och 5),
      också det som R18 *Inte kontrollerat* tar upp
- [ ] T113 [P] [US1] Acceptanstest us1_s9, avbrott efter uppackningen följt av en ny körning
      (`quickstart.md:27`), zip i zip, trasig och för stor (R18 punkt 2, 4–6), och en zip-fil i och
      utanför en genremapp (FR-013a, tabellen i `spec.md`, *Clarifications*, #121)
- [ ] T114 [US1] `PackaUpp`, `zip i zip` och undantaget från väntetiden i `besluta` i
      `src/sortering/doman/`, i stället för att zip-filen ligger kvar (fas 2)
- [ ] T115 [P] [US1] `src/sortering/adaptrar/zip.ts` (R18 punkt 1 och 5) och Drive-adapterns
      uppladdning och sökning på `urZip` (R18 punkt 1 och 2)
- [ ] T116 [US1] Uppackningen i körningen: frågan efter redan uppackade poster, uppladdningen till
      zip-filens mapp så att en genremapp gäller (R18 punkt 1, FR-013a, #121), uppladdade filer
      sist i kön och revisionsraden `uppackad` (R15 punkt 6, R18 punkt 1–3,
      `contracts/revisionslogg.md:29`)
- [ ] T209 [US1] Texten i `docs/information-till-djs.md` säger igen att zip-filer packas upp, också i en
      genremapp, och ägaren kopierar den till README i Drive. Görs när T116 är driftsatt (huvudagenten)
- [ ] T117 [US1] Demo av US1 med DJ:s, med datum i `docs/drift.md` (`quickstart.md:57`)
      (huvudagenten)

---

## Phase 5: Skiva 4, samma genre och artist i samma mapp (US2)

**Mål**: flera genrer i ett fält och förslag på genrer (FR-015, FR-023a, plan.md skiva 4).
Genrereglerna finns från T169, och us2_s2 från fas 2. Reglerna för artister och T122
(`artister.json`) utgår, eftersom artisten inte ger någon mapp (ägarens beslut 2026-12-31).

**Förutsätter**: ägaren har konsoliderat genrelistan (`spec.md`, avsnittet *Assumptions*).

**Klart när**: `make check` och `make e2e` är gröna, us2_s1–s5 finns i kravmatrisen, nya begrepp
står i `docs/doman/ordlista.md` och demon är gjord.

- [ ] T118 [US2] Genrelistan och genrereglerna från T170 kompletterade med det som provkörningarna
      visar, i `config/sortering/genrer.json` (`contracts/konfiguration.md`)
- [ ] T119 [P] [US2] Enhetstester för delningen av `data-model.md` `Taggar.genrer`
      (R17 punkt 4) och förslagen (FR-023a)
- [ ] T120 [P] [US2] Acceptanstester us2_s1, us2_s3, us2_s4 och us2_s5 (us2_s2 finns från T134)
- [ ] T121 [US2] Delningen av `data-model.md` `Taggar.genrer` i `src/sortering/doman/`.
      Genrereglerna finns från T169
- [ ] T123 [US2] Fältet `forslag` i sammanställningen med källan `taggar`
      (`contracts/revisionslogg.md:66`)
- [ ] T136 [US2] Demo av US2 med DJ:s innan fas 6 påbörjas, med datum i `docs/drift.md`
      (constitution I) (huvudagenten)

---

## Phase 6: Skiva 5, skälen och filerna i Sorterat (US4 s2 och s3)

**Mål**: ägaren ser skälen per fil och filerna i Sorterat som ligger fel, saknar taggar eller
har en okänd genre (FR-023, R21 punkt 1 och 2, plan.md skiva 5). DJ:arna märker inget.

**Klart när**: `make check` och `make e2e` är gröna, us4_s2 och us4_s3 finns i kravmatrisen,
körtiden är mätt med kontrollen inräknad, nya begrepp står i `docs/doman/ordlista.md` och demon
är gjord.

- [ ] T124 [P] [US4] Enhetstester för blocket som kontrolleras (R21 punkt 1), märkningen mot
      platsen och listorna felplacerad, saknar taggar och okänd genre (R21 punkt 2)
- [ ] T125 [P] [US4] Acceptanstester us4_s2 och us4_s3, och att en fil i Sorterat aldrig flyttas
      eller byter namn (FR-003d)
- [ ] T126 [US4] Kontrollen av Sorterat och fälten `manuell` och `sorterat` i sammanställningen
      i `src/sortering/doman/` (`contracts/revisionslogg.md:60` och `:65`)
- [ ] T127 [US4] Kontrollen i körningen efter filerna i Osorterat, med den tid som är kvar
      (R15 punkt 3), och utelämnad när tiden inte räcker
- [ ] T128 [US4] Körtiden mätt igen i testmiljön med kontrollen inräknad, och resultatet i R15
      (R15 *Kostnad*) (huvudagenten)
- [ ] T137 [US4] Demo av US4 med ägaren: en provkörning och sammanställningen för en riktig
      körning läses tillsammans, med datum i `docs/drift.md` (constitution I) (huvudagenten)

---

## Phase 7: Skiva 6, taggar från extern källa (US3, blockerad av R14)

**Mål**: filer som saknar genre, artist eller titel får dem från en extern källa
(FR-017–FR-021, plan.md skiva 6).

**Blockerad**: R14 är öppet. Biblioteket för att skriva taggar väljs efter R14, och US3:s
uppgifter för tester och kod skrivs först då (R21 punkt 4, `plan.md:25-26`).

- [ ] T129 [US3] R14 beslutat med ägaren: källan och den juridiska bedömningen i
      `research/R14-extern-kalla-for-taggar.md` (FR-017) (huvudagenten)
- [ ] T130 [US3] Biblioteket för att skriva taggar valt och motiverat som nytt beroende
      (constitution III, R21 punkt 4) (huvudagenten)
- [ ] T131 [US3] US3:s uppgifter skrivna i den här fasen ur `spec.md`, *User Story 3*, FR-017–FR-021
      och `quickstart.md` avsnitt 4, med kontexten `taggning` (`docs/doman/kontextkarta.md`), och
      `/speckit-analyze` körd (huvudagenten)
- [ ] T132 [US3] `docs/information-till-djs.md` uppdaterad innan US3 driftsätts (FR-017)
      (huvudagenten)

---

## Phase 8: Tillägg till skiva 1, nya genrer ur signerade genretaggar (US2 s9–s14)

**Mål**: en ny genre går att skapa med genreredigeraren, utan PR och driftsättning (#134, FR-016a och
FR-016b, R26). Fasen görs före fas 3 trots numret (ägarens beslut 2027-01-01).

**Tre PR:er**: F1, tjänsten, har T217–T224. F2, genreredigeraren, har T225–T228 och öppnas när F1 är
driftsatt. T229 görs efter mergen av F2. F3, tydligheten i genreredigeraren (#145), har T233–T235.

**Klart när**: `make check` är grön, US2 s9–s14 har gröna märkta tester, alla PR:erna är mergade och
ägarens väntande låt har skapat sin genre i prod.

### F1. Tjänsten

- [X] T217 [US2] Prov i testmiljön av `appProperties` på mappar: skapa en märkt, märk en befintlig, byt
      namn och läs dem i listningen. Utfallet skrivs i R26 och `docs/drift.md`. Görs före T222
      (huvudagenten)
- [X] T218 [P] [US2] Facit i JSON under `tests/` med påhittade genretaggar, signaturer och genrer, och
      enhetstester i `tests/unit/sortering/` för genren ur taggen, igenkänningen av en skapad genre och
      jämförelsen av särskrivna ord (R26 punkt 1, 4, 6 och 10)
- [X] T219 [P] [US2] Integrationstester i `tests/integration/sortering/`: signaturen läst ur alla format,
      mappens märkning i båda fallen, `nyGenre` i revisionsraden, två mappar för samma genre, en skapad
      genre som genremapp i Osorterat, `5 OTHER`, en omdöpt mapp, tidsbudgeten och den begränsade
      körningen (R26 punkt 2, 3 och 5–8)
- [X] T220 [US2] Acceptanstester för US2 s9–s14 i `tests/e2e/sortering/sortering.test.ts`
- [X] T221 [US2] Genren ur taggen, de skapade genrerna och jämförelsen i `src/sortering/doman/`
      (R26 punkt 4 och 6, `data-model.md`, `Genre.namn`)
- [X] T222 [P] [US2] Signaturen i `src/sortering/adaptrar/taggar.ts` och märkningen av mappar i
      `src/sortering/adaptrar/drive.ts` (R26 punkt 1–3 och 5, `data-model.md`, `Taggar.signerad`)
- [X] T223 [US2] Låtar med okänd genre avgörs sist, och genren skapas, i `src/sortering/tillampning/`,
      också i provkörningen (R26 punkt 7 och 8)
- [X] T224 [US2] Kontroll i testmiljön efter driftsättningen: en signerad och en osignerad påhittad låt i
      samma körning, med en provkörning före (huvudagenten)

### F2. Genreredigeraren

- [X] T225 [US2] Prov i `tests/genreredigerare/`: signaturen mot facit i T218 i alla format, bekräftelsen
      med mappen och tipset om bindestreck, en tagg utan siffra, `5 OTHER`, Sorterat som inte är läst,
      en tagg som låten redan har, byte av genre, ångra och att övriga
      taggar är oförändrade (FR-016b, R26 punkt 1, 2, 9 och 10)
- [X] T226 [US2] Signaturen och bekräftelsen i `verktyg/genreredigerare/` (FR-016b, R26 punkt 9)
- [X] T227 [US2] Texten om nya genrer i `docs/information-till-djs.md` och `README.md`: hur en genre
      skapas, bindestreck i ord som hör ihop, och att en mapp som skapas för hand inte blir en genre
      (huvudagenten)
- [X] T228 [US2] Ägaren kontrollerar i Serato att en signerad kopia av en låt har kvar signaturen och
      cue points. Rekordbox provas inte (ägarens beslut 2027-01-01). Utfallet skrivs i R26 (huvudagenten)
- [ ] T229 [US2] Provet i prod med ägarens väntande låt, efter ägarens ja, med utfallet i `docs/drift.md`
      (huvudagenten)

### F3. Tydligheten i genreredigeraren (#145)

- [ ] T233 [US2] Prov i `tests/genreredigerare/`: rutan vid `o` med Enter, `f` och Esc, flera låtar, en tagg
      som inte kan bli en genre, en signerad låt och en känd genre utan ruta, Sorterat som inte är läst,
      en låt som inte går att signera, ångra, och raderna i genrevalet (FR-016c, R26 punkt 9)
- [ ] T234 [US2] Rutan vid `o` och raderna i genrevalet i `verktyg/genreredigerare/` (FR-016c, R26 punkt 9)
- [ ] T235 [US2] Den gröna raden och rutan vid `o` i `docs/information-till-djs.md`, `README.md` och README i
      Drive (huvudagenten)

## Dependencies & Execution Order

### Faserna

- **Fas 1** (skiva 0) blockerar allt annat (constitution VI). PR A väntar på #15 och #16, och
  PR B också på #17.
- **Fas 2** (skiva 1) blockerar fas 3–7. Prods schema startas först efter T104.
- **Fas 3, 4, 6** bygger på fas 2 och kan i princip tas i vilken ordning som helst, men planen
  tar dem i ordning. Demon av US1 (T117) görs efter fas 3 och 4, av US2 (T136) efter fas 5
  och av US4 (T137) efter fas 6.
- **#134** (en ny genre utan kodändring) görs före fas 3, som ett tillägg till skiva 1, som redan har
  US2 s2 och s8 (ägarens beslut 2027-01-01). Resten av US2 (fas 5) väntar fortfarande på demon av
  US1 (T117). Uppgifterna står i fas 8.
- **Fas 5** väntar dessutom på ägarens konsoliderade genrelista.
- **Fas 7** väntar på R14 och läggs sist.

### Inom en fas

- Beroenden (T068, T109) före testerna, så att testerna fallerar av rätt skäl.
- Testerna före koden: `testskrivare` visar att de är röda, och huvudagenten committar.
- Domänen före tillämpningen, tillämpningen före kompositionsroten. Adaptrarna kan göras
  parallellt med tillämpningen när portarna finns.
- OpenTofus prov (T061, T080, T081) före modulen. Modulen skriver huvudagenten efter ägarens ja.
- T096 före T081 och T101, eftersom larmpolicyn behöver etikettvärdet.
- Id:n T133–T137 kom till efter analysen och står där de hör hemma, inte i nummerordning.

### Parallellt

- Fas 1, PR A: T059, T060 och proven för T152 och T153 samtidigt, sedan T062, T063, T152 och
  T153. T066 när som helst. PR B, i ordning: T164 och T067, T061,
  T064, T065, T165 och merge. Sedan T163 i en egen PR.
- Fas 2, tester: T069–T083, T133 och T134 är olika filer och kan skrivas samtidigt.
- Fas 2, kod: T084, T085 och T087 samtidigt, sedan T086 och T088. T090–T093 samtidigt när
  portarna i T089 finns.
- Fas 4: T110, T111, T112 och T113 samtidigt. T115 parallellt med T114.

## Implementation Strategy

1. **MVP**: fas 1 och 2. Efter fas 2 sorterar tjänsten i prod, med provkörning och larm.
   Stanna, kontrollera prod enligt `quickstart.md` avsnitt 3 och låt DJ:arna använda den.
2. **Resten av US1**: fas 3 och 4, sedan demo med DJ:s innan US2 påbörjas.
3. **US2 och US4**: fas 5 när genrelistan är konsoliderad, och fas 6.
4. **US3**: fas 7 när R14 är beslutat. Uppgifterna skrivs då.
