# Implementation Plan: Sortering av musikfiler i Drive

**Branch**: `002-sortering-plan` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

**Input**: Specen i `specs/002-sortering/spec.md`, mergad i #68. Besluten R1, R10 och R13 i
`specs/001-arbetssatt/research/`, och R14–R22 och R24 i [research.md](./research.md).

**Status**: Godkänd av ägaren, mergad i #69 (2026-12-27).

## Summary

Ett Cloud Run-jobb i `europe-north2` som Cloud Scheduler startar var 10:e minut, utom mellan
03:00 och 07:00, går igenom den
delade enheten, räknar fram ett beslut för varje fil i Osorterat med rena funktioner (genre,
artist och titel ur taggarna, genrelistan och mappningsreglerna) och genomför besluten med ett
anrop per fil i Drive. Varje ändring får en revisionsrad före och efter, och varje körning en
sammanställning. Inget sparas mellan körningarna utom en märkning på filerna i Drive. US1, US2
och US4 byggs i kontexten `sortering`. US3 får en egen kontext, `taggning`, och väntar på R14.

## Technical Context

**Language/Version**: TypeScript 6.0 på Node.js 24, körd utan byggsteg (R1, R22 punkt 3)

**Primary Dependencies**: `@googleapis/drive` 28.0.0 (R1), `music-metadata` 13.9.0 (R1),
`@tokenizer/range` 1.0.1 (ny, R17), `yauzl` 3.4.0 och `@types/yauzl` 3.4.0 (nya, R18).
Biblioteket för att skriva taggar väljs efter R14, innan US3:s uppgifter (R21 punkt 4)

**Storage**: Inget eget lager. Drive (filerna och märkningen i `appProperties`), Cloud Logging
(revisionsbucket 396 dagar i `europe-north2`, R19)

**Testing**: Vitest 5.1.2 på nivåerna enhet, integration, acceptans och rök (R22 punkt 5),
dependency-cruiser, täckning och kravmatris i `make check`

**Target Platform**: Cloud Run-jobb (Linux-container `node:24-slim`), Cloud Scheduler i
`europe-west1` (R1)

**Project Type**: Schemalagt jobb utan gränssnitt

**Performance Goals**: En ny fil sorterad inom 15 minuter för 95 % av filerna utanför pausen
03:00–07:00 (SC-001, se *Ändring i specen*). 5 000
filer inom ett dygn (SC-004), beräknat till ungefär fyra timmar, utöver nattpausen (R15 punkt 3)

**Constraints**: Inget raderas, skrivs över eller finns på två ställen (princip VIII). Högst
10 kr per månad (SC-007, R15 *Kostnad*). Bara tre taggar och de Drive-fält som behövs läses
(FR-007). En agentsession läser aldrig prods data (R10 punkt 3)

**Scale/Scope**: Tusentals filer i början, därefter högst 100 per dag (R1). Fyra user stories,
varav US3 är blockerad av R14

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Princip | Krav | Hur planen uppfyller det | Status |
|---------|------|--------------------------|--------|
| I. Specen styr | Plan godkänd separat, små vertikala skivor, vad användarna möter efter varje skiva, demo innan nästa story | Skivorna nedan, var och en hela vägen till prod. Demo efter US1. Planen väntar på godkännande | Uppfyllt |
| I. Fakta hittas inte på | Okontrollerade uppgifter blir frågor | Varje beslut har underlag med källa och ett avsnitt *Inte kontrollerat*. Frågorna till ägaren står nedan | Uppfyllt |
| II. Verifierbar logik | Rena funktioner, regler som data, test per scenario med märkning, 100 % grentäckning i `doman`, tidsgräns | R22 punkt 2 och 5, R20. Testerna märks `// scenario: 002 usN_sM` | Uppfyllt |
| III. Kodhälsa och beroenden | Nya beroenden motiveras i planen | `@tokenizer/range` (R17) och `yauzl` (R18) motiveras med alternativ | Uppfyllt |
| IV. DDD | Kontexter enligt kontextkartan, ordlista, djupet bestäms med ägaren | `docs/doman/kontextkarta.md` och `ordlista.md` skapas i den här PR:en. Djupet: taktisk DDD i liten skala, två kontexter (R22 punkt 1). Ägaren godkänner med planen | Uppfyllt efter godkännande |
| IV. Arkitekturkontroll | dependency-cruiser och arkitekturgrinden | Reglerna i `.dependency-cruiser.cjs` gäller oförändrade | Uppfyllt |
| V. Pragmatisk | DRY, portar för externa tjänster, spårljus, YAGNI | Konfigurationen är en källa (R20). Varje extern tjänst bakom en port. Första skivan är ett spårljus. FR-020 byggs inte (R21 punkt 3) | Uppfyllt |
| VI. Miljöer | local, test, prod. Kedjan provad med en tom ändring före riktig kod | R22 punkt 7–8. #15–#17 är förutsättningar för första skivan | Uppfyllt för del A av skiva 0: kedjan provades med en tom ändring 2026-12-28 (#16). #17 krävs före del B (ägarens beslut 2026-12-28) |
| VII. IaC och kostnad | Allt i OpenTofu, `europe-north2`, 10 kr per månad, extern tjänst provad utifrån | `infra/sortering/` (R19 punkt 5). Körningarna ryms i gratisnivån (R15 *Kostnad*), larmen i test och prod kostar cirka 8 kr per månad från tidigast september 2027 (R19). Larmen går till den adress som provades för budgetlarmet, genom en kanal per miljö (R24 punkt 11) | Uppfyllt |
| VIII. Förstör aldrig en fil | Flytt utan radering, avbrott, omkörning, MD5, provkörning, manuell hantering | R16 (ett anrop, kontroll före och efter, port utan raderande anrop), R15 (ordning, ingen överlappning), R18 (idempotent zip), provkörning i första skivan | Uppfyllt |
| Säkerhet | Inga personuppgifter i repot, OIDC, ingen nyckelfil, minsta behörighet | Miljöns id i ignorerade filer lokalt och i miljöhemligheter i CI. Tjänstekontot utan nyckel (#15). Ägaren läser sammanställningen, aldrig agenten | Uppfyllt |

**Efter fas 1**: kontrollen är gjord om med datamodellen och kontrakten. Inga nya avvikelser.
Del A av skiva 0 (#83, utan ändringar i `infra/`) mergas när #15 och #16 är klara. Del B, som
driftsätter jobbet, kräver också #17 (ägarens beslut 2026-12-28).

## Vad användarna möter efter varje skiva

En skiva är en PR, utom skiva 1, som delas i sju (A, B, B2, C, D1, D2 och E, ägarens beslut 2026-12-29 och 2026-12-30, `tasks.md`, fas 2). När den är mergad är den driftsatt till test och prod (constitution I).
Prods schema startas först efter skiva 1:s kontroller i [quickstart.md](./quickstart.md)
avsnitt 3.

| Skiva | Story | Scenarier | Vad DJ:arna möter |
|-------|-------|-----------|-------------------|
| 0 | Uppstart #15–#17 | Tom ändring genom kedjan | Inget. Jobbet finns men gör inget |
| 1. Spårljus | US1, US2, US4 | US1 s1–s7, s10–s12, US2 s2 (artistfältet i filnamnet) och s8 (en genre med undermappar) och US4 s1 (provkörning), s4 (larm) | README:n i Drive. Filer med fullständiga taggar och en genre i listan hamnar i Sorterat inom en kvart, med hela artistfältet i filnamnet. Annat hamnar i `Manuell hantering`. Tills skiva 2 går en fil med samma innehåll och samma taggar som en sorterad fil till `Manuell hantering` som en krock. En fil med samma innehåll men andra taggar får en annan plats och flyttas till Sorterat, där den ligger kvar också efter skiva 2 (FR-003d). Den syns inte som dubblett förrän ägaren ser den. Tills skiva 3 ligger zip-filer kvar i Osorterat |
| 2 | US1 | s8 | Dubbletter går till `Dubbletter` |
| 3 | US1 | s9 | Zip-filer packas upp. Demo av US1 med DJ:s |
| 4 | US2 | s1, s3–s5 | Fler filer sorteras, varianter av en genre hamnar i samma mapp. Ägaren ser förslag på genrer. Börjar när ägaren har konsoliderat genrelistan (specens Assumptions) |
| 5 | US4 | s2, s3 | Inget nytt för DJ:arna. Ägaren ser skäl och felplacerade filer |
| 6 | US3 | s1–s5 | Filer utan genre får den från den externa källan. Börjar när R14 är beslutat. Texten till DJ:arna uppdateras innan |

#134 (en ny genre utan kodändring) görs före skiva 2, som ett tillägg till skiva 1 (ägarens beslut
2027-01-01). Skiva 4 väntar fortfarande på demon av US1 efter skiva 3. Besluten står i
[R26](./research/R26-nya-genrer.md) (godkänd av ägaren 2027-01-01). Inga nya beroenden,
behörigheter eller kostnader. Den delas i tre PR:er:

| PR | Scenarier | Vad DJ:arna möter |
|----|-----------|-------------------|
| F1. Tjänsten | US2 s9–s14 | Inget nytt, eftersom ingen låt är signerad än |
| F2. Genreredigeraren | FR-016b | En ny genre går att skapa med verktyget. README i Drive säger det, och att en mapp som skapas för hand inte blir en genre. Ägarens väntande låt är provet i prod |
| F3. Tydligheten i genreredigeraren (#145) | FR-016c | Verktyget säger till innan en låt med en ny genre som inte är skapad flyttas till Osorterat, och genrevalet visar raden `+ Skapa genren`. README i Drive säger det |

Provkörningen och larmet ligger i skiva 1, före sin story, eftersom princip VIII kräver en
provkörning innan prod körs och eftersom jobbet körs utan att någon tittar. Platsens form
(US2 s2 och s8) ligger också i skiva 1, eftersom en fil aldrig flyttas ur Sorterat (FR-003d).
Artistmapparna togs bort före starten (ägarens beslut 2026-12-31).

## Kantfallen i specen

| Kantfall (spec.md, Edge Cases) | Avgörs i | Beslut i korthet |
|--------------------------------|----------|------------------|
| Zip i zip, lösenordsskyddad eller trasig | R18 punkt 4–5 | Inre zip packas inte upp. Lösenord eller trasig: orörd till `Manuell hantering` |
| Otillåtna tecken i namn | FR-008, FR-008b, R17 punkt 7 | Beets förval, 255 byte i UTF-8 per namn och 140 tecken från `Sorterat/`, titeln kortas och artisten står kvar, tomt namn räknas som saknad tagg |
| Två filer med samma taggar i samma körning | R15 punkt 5 | Den som skapades först får platsen, den andra är en krock. Samma vid omkörning |
| Undermapp i Osorterat | R15 punkt 6, FR-013a | Filerna sorteras, mappen ligger kvar. En genremapp avgör genren |
| Fil under uppladdning | FR-002a, R15 punkt 8 | 5 minuters väntetid från den senaste av `createdTime` och `modifiedTime`. En fil från Google Drive för datorn har tiderna från datorn och väntar oftast inte (R16). Då skyddar kontrollen före flytten (R16 punkt 2) |
| Tusentals filer | R15 punkt 3 | Tidsbudget 8 minuter, resten nästa körning |
| Drive otillgängligt eller kvoten slut | R16 punkt 6 | Omförsök med väntan, sedan felkod och larm. Det som hann flyttas är klart |
| Överlappande körningar | R15 punkt 3–4 | Tidsgränsen under intervallet, och kontroll av pågående körningar |
| ID3v1 och ID3v2 säger olika | R17 punkt 2 | Formatets egen tagg (ID3v2) gäller |
| Två ID3v2-taggar efter varandra | R17 punkt 2 | Den första gäller, och luckorna fylls ur nästa (FR-007a) |
| En M4A har både `©gen` och `gnre` | R17 punkt 2 | `©gen` gäller oavsett ordningen, `gnre` bara när `©gen` saknar värde (FR-007b) |
| DJ ändrar cue points under en taggskrivning | R21 punkt 3–4 | Tjänsten skriver inte i Sorterat. I Osorterat kontrolleras MD5 och ändringstid precis före |
| Fil utan taggar direkt i Sorterat | R21 punkt 2 | Tas upp i sammanställningen under *saknar taggar*, flyttas inte |
| Regel som pekar på en genre utanför listan | R20 punkt 3 | Underkänns i `make check` och när jobbet startar |
| En skapad genremapp byter namn, tas bort eller finns två gånger | FR-016a, R26 punkt 6 | Mappens nuvarande namn gäller. Av två gäller den som skapades först |
| Avbrott efter uppackning | R18 punkt 2 | Posterna märks med zip-filens id och laddas inte upp igen |

## Frågor till ägaren

Värden och regler som specen inte avgör. Alla besvarade 2026-12-26: ägaren valde förslaget i
fråga 2–6 och gav ett eget svar på fråga 1. Svaren står i besluten.

| Nr | Fråga | Förslag | Alternativ |
|----|-------|---------|------------|
| 1 | Hur ofta ska jobbet köras? | **Besvarad 2026-12-26**: var 10:e minut, utom mellan 03:00 och 07:00. Körningarna ryms i gratisnivån (R15) | — |
| 2 | Vilka tecken delar flera genrer i ett fält? | **Besvarad**: flera värden och `;` (R17 punkt 4) | Också `/` och `,` |
| 3 | Vilka varianter markerar medverkande artister? | **Besvarad**: ` feat. ` och ` ft. ` oavsett skiftläge, också inom parentes (R17 punkt 5). Inaktuell sedan 2026-12-31: artisten ger ingen mapp | Också `featuring`, `feat` utan punkt, `with` |
| 4 | Gränserna för zip-filer | **Besvarad**: 2 GiB packat, 4 GiB uppackat, 500 poster (R18 punkt 6) | Andra värden |
| 5 | Provkörningen och larmet i första skivan, före US4 | **Besvarad**: ja (se ovan) | Följa prioriteringen och vänta till US4 |
| 6 | FR-020, taggar i filer i Sorterat | **Besvarad**: byggs inte i spec 002 (R21 punkt 3) | Bygga efter Serato-provet |

## Ändring i specen

Pausen 03:00–07:00 (fråga 1) ändrar beteende som specen beskriver, så specen ändras först
(constitution I). Ägaren godkände ändringen 2026-12-26, och den står i `spec.md`:

| Var | Före | Nu |
|-----|-------|---------|
| FR-002 | "…så att en ny fil är sorterad inom 15 minuter (R1)." | "…så att en ny fil är sorterad inom 15 minuter (R1), utom mellan 03:00 och 07:00 svensk tid, då inga körningar görs. En fil som läggs i Osorterat mellan 02:45 och 07:00 ligger på rätt plats senast 07:15." |
| SC-001 | "95 % av nya filer … inom 15 minuter efter att de lades i Osorterat." | "95 % av nya filer som läggs i Osorterat mellan 07:00 och 02:45 … inom 15 minuter. Filer som läggs mellan 02:45 och 07:00 ligger på rätt plats senast 07:15." |
| US1, ny scenario 12 | — | "**Given** filen `natt.mp3` i Osorterat klockan 03:30, **When** klockan är 07:15, **Then** ligger filen i Sorterat, och ingen körning har gjorts mellan 03:00 och 07:00." |
| Clarifications | — | "Q: Behöver sorteringen gå på natten? → A: Nej, inte mellan 03:00 och 07:00 svensk tid. Det håller körningarna inom gratisnivån." |
| FR-002a | "…Värdet står i konfigurationen." | "…Värdet står i konfigurationen. Väntetiden gäller inte en fil som tjänsten har packat upp ur en zip-fil (FR-003b) i samma körning, eftersom den är färdig när den laddas upp. Läggs en sådan fil i Osorterat igen väntar den som andra filer." Godkänt efter agentgranskningen av #69 (2026-12-26 och 2026-12-27), med två rader i Clarifications |

Gränsen 02:45 kommer av att den sista körningen före pausen startar 02:50 och att en fil
väntar 5 minuter (FR-002a). Tiden är svensk tid med sommartid (`Europe/Stockholm`). Schemat
står på ett ställe, `config/sortering/installningar.json`, som data (intervall, paus och
tidszon), inte som ett cron-uttryck. OpenTofu bygger cron-uttrycket ur datan, och OpenTofus
test kontrollerar att det blir `*/10 0-2,7-23 * * *`. Domänen har en ren funktion som ger
första körningen efter en tidpunkt ur samma data, med JavaScripts inbyggda `Intl` för
tidszonen, och scenario 12 prövas av ett Vitest-test märkt `// scenario: 002 us1_s12` mot den.
Inget bibliotek för cron behövs (R15 punkt 1).

## Project Structure

### Documentation (this feature)

```text
specs/002-sortering/
├── spec.md
├── benchmark.md
├── plan.md                  # den här filen
├── research.md              # index över R14–R22 och R24
├── research/R14–R22, R24    # besluten
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── revisionslogg.md     # revisionsrader och sammanställning
│   ├── konfiguration.md     # genrelistan, reglerna, inställningarna, miljövariabler
│   └── jobbet.md            # kommandot, slutkoder, mapparna, behörigheter
└── tasks.md                 # skrivs av /speckit-tasks
docs/doman/kontextkarta.md, docs/doman/ordlista.md   # nya
docs/information-till-djs.md                          # avsnittet "Så använder du mapparna"
```

### Source Code (repository root)

```text
src/
├── sortering/
│   ├── index.ts                 # publicerad modul
│   ├── doman/                   # taggar, genre, filnamn, sorteringsplats,
│   │                            # beslut, index, sammanställning, konfigurationens kontroll
│   ├── tillampning/             # körningen, portarna
│   └── adaptrar/                # drive, taggar, zip, logg, korningar, konfiguration, klocka
├── taggning/                    # US3, efter R14
└── ingangar/
    └── jobb.ts                  # kompositionsroten för Cloud Run-jobbet
config/sortering/                # genrer.json, installningar.json
tests/
├── unit/        # *.test.ts: doman och tillampning
├── integration/ # *.test.ts: adaptrarna
├── e2e/         # *.test.ts: acceptansscenarierna
├── rok/         # *.test.ts: röktestet i testmiljön
└── hjalp/       # påhittade ljudfiler, Drive i minnet
infra/sortering/ # OpenTofu: jobb, schema, tjänstekonto, larmpolicy
infra/ci/        # OpenTofu, körs av ägaren: CI:s identitet, register, revisionsbucket, sink
Dockerfile
```

**Structure Decision**: En katalog per kontext med lagren `doman`, `tillampning` och
`adaptrar`, som `.dependency-cruiser.cjs` redan kräver. Python-testerna i `tests/unit/` för
arbetssättet ligger kvar bredvid Vitest-testerna.

## Ändringar i verktygen som uppgifterna ska ta med

- `tsconfig.json`: `erasableSyntaxOnly` och `allowImportingTsExtensions` (R22 punkt 3).
- `Makefile`: `make sammanstallning MILJO=…` (R19 punkt 2), röktestets mål i CI, och att
  `make check` kör kontrollen av konfigurationen (R20 punkt 3). Konfigurationsfilerna läggs
  till i Prettiers formatkontroll.
- Skillsen `acceptanstester` och `lager-och-kontexter` har platshållare (`[PROJEKT: …]`) som
  fylls i med R22 punkt 5 och kontextkartan. Ändringen rör `.claude/` och förgranskas.
- `docs/drift.md`: engångsstegen för testmiljöns delade enhet, mapparna i prod och README i
  Drive (finns redan som avsnitt 5).
- Innan texten till DJ:arna kopieras till Drive kontrolleras menyvalet för offline i Google
  Drive för datorn på en Mac.

## Complexity Tracking

Inga avvikelser från constitution som behöver motiveras.
