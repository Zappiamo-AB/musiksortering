# Tasks: Arbetssättet för specdriven agentisk utveckling

**Input**: [research.md](./research.md) och uppstartschecklistan (`docs/uppstartschecklista.md`).
Arbetssättet har ingen `spec.md` eller `plan.md`, så uppgifterna pekar på besluten.

Uppgifts-id tas med `python3 scripts/uppgifter.py nasta`. CI bockar av efter merge.

## Format: `[ID] [P?] Beskrivning`

- **[P]**: kan göras parallellt (olika filer, inga beroenden)

---

## Phase 1: Uppstart, verktygskedjan för TypeScript (#9)

**Mål**: `make install`, `make check`, `make test` och `make e2e` fungerar i en ny worktree med
låsta beroenden och en total tidsgräns på varje testkommando (R9, constitution II, III och VII).

**Klart när**: `make check` är grön på grenen och i CI, och proven i T001 visar att den blir
röd vid varje sorts fel.

- [X] T001 Prov i `tests/unit/` som visar att `make check` blir röd vid ett fallerande
      Vitest-test, ett lintfel, ett formatfel och ett typfel, att `scripts/tidsgrans.py`
      avbryter ett kommando (med barnprocesser) som överskrider gränsen och svarar med en
      slutkod skild från 0, och att ett kommando inom gränsen får behålla sin slutkod (R9 punkt 5)
- [X] T002 [P] `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.json`,
      `eslint.config.js`, Prettiers inställning, `vitest.config.ts` och `node_modules/` i
      `.gitignore`, med versionerna och tidsgränserna per test i R9 punkt 1–5
- [X] T003 [P] `scripts/tidsgrans.py`: kör ett kommando med en total tidsgräns, bara
      standardbiblioteket (R9 punkt 5)
- [X] T004 `Makefile` med `install`, `lint`, `typkontroll`, `test`, `e2e` och `check`,
      hookarnas Python-prov lokalt, de totala tidsgränserna och grindarnas mål utanför `check`
      (R9 punkt 5–7, `docs/grindar.md` avsnittet *Makefile och CI*)
- [X] T005 `.github/workflows/ci.yml`: Node från `.nvmrc` med `actions/setup-node` fäst med
      SHA och `npm ci` i *Projektets kontroller* och *verktyg*, Python-proven hoppas över i
      *Projektets kontroller* (R9 punkt 6), och
      ekosystemet `npm` i `.github/dependabot.yml` (R9 punkt 2)

---

## Phase 2: Uppstart, arkitekturkontroll och arkitekturgrind (#10)

**Mål**: `make check` underkänner brott mot lagren och de publicerade modulerna
(dependency-cruiser) och kör arkitekturgrinden mot en skyddad baslinje (R8 punkt 8,
R9 punkt 3, constitution IV, `docs/grindar.md`).

**Klart när**: `make check` är grön på grenen och i CI, och proven i T006 visar att kontrollen
blir röd vid varje sorts brott.

- [X] T006 Prov i `tests/unit/` som visar att `make arkitektur` blir röd på ett påhittat projekt
      i en temporär katalog när `doman` importerar `tillampning` eller `adaptrar`, när
      `tillampning` importerar `adaptrar`, när en kontext importerar en annan kontexts inre
      lager i stället för `src/<kontext>/index.ts` och när det finns en cykel, att den är grön
      på ett projekt utan brott och när brottet bara är en typimport (`import type`), att
      `make check` kör `arkitektur` och `arkitekturgrind`, och att agentskyddet nekar en
      autonom session att skriva `.dependency-cruiser.cjs` (R8 punkt 8)
- [X] T007 [P] Prov i `tests/unit/` för `scripts/adaptrar/typescript_beroenden.py`: JSON från
      dependency-cruiser blir formatet för beroenden i `docs/grindar.md`, med kompositionsroten
      som nyckel, utan filer utanför kontexterna, utan importer inom samma kontext och utan
      typimporter, och adaptern stannar med en slutkod skild från 0 när dependency-cruiser
      misslyckas (R8 punkt 2 och 8)
- [X] T008 [P] `dependency-cruiser` och `jscpd` i `package.json` och `package-lock.json` med
      versionerna i R9 punkt 3
- [X] T009 `.dependency-cruiser.cjs` med reglerna i R8 punkt 8 och målet `make arkitektur`
- [X] T010 `scripts/adaptrar/typescript_beroenden.py`, bara standardbiblioteket (R8 punkt 8)
- [X] T011 Avsnittet `arkitektur` i `config/grindar.json`, den första
      `config/arkitektur-baslinje.json`, `arkitektur` och `arkitekturgrind` i `check`, och
      `.dependency-cruiser.cjs` i `skyddat.filer` i `agent/projekt.json` (R8 punkt 8,
      `docs/grindar.md` avsnitten *Inställningen* och *Första baslinjen*)

Tillägg efter #28 (#31): avbockningen efter merge känner inte igen PR-mallens rad, så T006–T011
bockades inte av.

- [X] T012 Prov i `tests/unit/test_uppgifter.py` som visar att `bocka-av` bockar av uppgifterna
      när PR-texten har PR-mallens rad ordagrant (`**Klara uppgifter:** T…`,
      `.github/pull_request_template.md`) och när raden står utan `**` (#31)
- [X] T013 `KLARA_RAD` i `scripts/uppgifter.py` godtar raden med och utan `**` (#31)
- [X] T014 [P] Prov i `tests/unit/` som visar att `scripts/matt.py historik` inte lägger till en
      rad när merge-commiten redan står i `docs/matt/historik.json`, att historiken då är
      oförändrad, att kommandot säger att raden hoppades över och slutar med slutkoden 0 (#31)
- [X] T015 [P] `scripts/matt.py historik` hoppar över en merge-commit som redan står i
      historiken, så att *Bocka av* kan köras om (#31)

Tillägg efter #28 (#29): ingen regel stoppar `adaptrar` från att importera en annan kontexts
publicerade modul, fast skillen `lager-och-kontexter` bara tillåter kontextens `tillampning` och
`doman` (R8 punkt 8).

- [X] T020 Prov i `tests/unit/test_arkitekturkontroll.py` som visar att `make arkitektur` blir
      röd när `src/<kontext>/adaptrar/` importerar en annan kontexts `src/<kontext>/index.ts`,
      och att den är grön när adaptrar importerar kontextens egna `doman`, `tillampning` och
      `adaptrar`, `src/gemensamt/index.ts`, och när importen från den andra kontexten bara är
      en typimport (`import type`) (#29)
- [X] T021 Regeln i `.dependency-cruiser.cjs` att `adaptrar` bara importerar kontextens egna
      `doman`, `tillampning` och `adaptrar` och `src/gemensamt/index.ts`, typimporter
      undantagna (R8 punkt 8, #29)

Tillägg efter #36 (#37): reglerna `doman-beror-bara-pa-egen-doman-och-gemensamt` och
`tillampning-beror-inte-pa-adaptrar` undantar inte kompositionsroten `src/ingangar/`, som inte
har några lager (R8 punkt 8).

- [X] T025 Prov i `tests/unit/test_arkitekturkontroll.py` som visar att `make arkitektur` är
      grön när `src/ingangar/doman/` importerar en kontexts `src/<kontext>/index.ts` och när
      `src/ingangar/tillampning/` importerar `src/ingangar/adaptrar/`, och att den fortfarande
      blir röd när en kontexts `doman` importerar en annan kontext (#37)
- [X] T026 Reglerna `doman-beror-bara-pa-egen-doman-och-gemensamt` och
      `tillampning-beror-inte-pa-adaptrar` i `.dependency-cruiser.cjs` undantar `src/ingangar/`
      (R8 punkt 8, #37)

---

## Phase 3: Uppstart, avbockningen känner igen fel form på raden Klara uppgifter (#33)

**Mål**: *Bocka av* godtar raden `**Klara uppgifter**: T…` med kolonet utanför fetstilen och
varnar när en rad nämner "Klara uppgifter" men inte känns igen, så att jobbet inte blir grönt
utan avbockning (R5, #33).

**Klart när**: `make check` är grön på grenen och i CI, och proven i T016 och T017 visar
tabellen nedan.

Ägarens beslut (2026-12-23): både och, en varning (`::warning::`) i stället för ett rött jobb.
HTML-kommentarerna tas bort först, som i dag. En rad nämner "Klara uppgifter" när den
börjar med orden, utan hänsyn till skiftläget och efter blanksteg, `-`, `*`, `+`, `>`, `#`,
ett nummer med punkt (`1.`, `2.`, `10.`) och `**` (ägarens beslut 2026-12-23, analysen B1 och
förgranskningen). Orden mitt i en mening och ett längre ord som "uppgifterna" ger ingen varning:

| Rad i PR-texten | Bockas av | Varning |
|---|---|---|
| `Klara uppgifter: T1` | ja | nej |
| `**Klara uppgifter:** T1` (PR-mallen) | ja | nej |
| `**Klara uppgifter**: T1` | ja | nej |
| `- Klara uppgifter: T1`, `### Klara uppgifter`, `Klara uppgifter T1` | nej | ja |
| `klara uppgifter: T1` | ja | nej |
| `Rättar raden **Klara uppgifter** i mallen.` | nej | nej |
| `2. Klara uppgifter: T1` | nej | ja |
| `Klara uppgifterna i Fas 2 bockades av för hand.` | nej | nej |
| PR-mallens rad står tom (PR utan uppgifter) | nej | nej |
| "Klara uppgifter" står bara i en HTML-kommentar | nej | nej |
| Ingen rad nämner "Klara uppgifter" | nej | nej |

- [X] T016 Prov i `tests/unit/test_uppgifter.py` som visar att `bocka-av` bockar av
      uppgifterna när raden står som `**Klara uppgifter**: T…` (tabellen ovan, #33)
- [X] T017 Prov i `tests/unit/test_uppgifter.py` som visar att `bocka-av` skriver en rad som
      börjar med `::warning::` för varje rad i tabellen ovan med "ja" under Varning, och ingen
      sådan rad för raderna med "nej", och att slutkoden är 0 i båda fallen (#33)
- [X] T018 `KLARA_RAD` i `scripts/uppgifter.py` godtar också kolonet utanför fetstilen, och
      kommentaren och docstringen nämner formen (#33)
- [X] T019 `bocka-av` i `scripts/uppgifter.py` skriver varningen enligt tabellen ovan (#33)

Tillägg efter agentgranskningen av #35 (ägarens beslut 2026-12-24): lint för Python med ruff,
utan formatering (R9 punkt 8).

- [X] T022 Prov i `tests/unit/` som visar att `make pythonlint` blir röd på en påhittad
      Python-fil med ett lintfel och en rad över 100 tecken, och grön utan dem, och att
      `make check` kör `pythonlint` på samma villkor som `pythonprov` (R9 punkt 8)
- [X] T023 `ruff.toml`, målet `pythonlint` i `Makefile` och steget i jobbet *verktyg* i
      `.github/workflows/ci.yml`, med ruff 0.17.8 (R9 punkt 8)
- [X] T024 De befintliga fynden i repots Python-filer rättas, så att `make pythonlint` och
      `make check` är gröna (R9 punkt 8)

Tillägg efter förgranskningen av #35 (ägarens beslut 2026-12-24): Python 3.12 eller nyare för
arbetssättets skript och hookar, utan undantag, och den autonoma starten med fast sökväg till
`/opt/homebrew/bin/python3.12` (R9 punkt 9).

- [X] T027 Prov i `tests/unit/` som visar att `make install` och `make check` stannar med ett
      fel som nämner 3.12 när `python3` först i PATH är äldre än 3.12, och går vidare med
      3.12 eller nyare; att `agent/start.sh` och `agent/i_sandladan.sh` anropar
      `/opt/homebrew/bin/python3.12 -E -s` och inte `/usr/bin/python3`, och att starten avbryter
      med ett tydligt fel när den tolken saknas; att hookkommandona som
      `scripts/agentskydd.py` skriver till sessionen och proxyns kommando för
      `scripts/agenttoken.py` i `scripts/agentprofil.py` använder samma tolk och sökväg och
      inte `/usr/bin/python3`; att sessionens profil från
      `scripts/agentprofil.py` inte ger skrivrätt under `/opt/homebrew`; och att `ruff.toml` har
      `target-version = "py312"` (R9 punkt 9)
- [X] T028 Kontrollen av versionen först i `make install` och `make check`, `target-version` i
      `ruff.toml`, och den fasta sökvägen med kontroll i `agent/start.sh` och
      `agent/i_sandladan.sh`, och samma tolk i hookkommandona i `scripts/agentskydd.py` och
      proxyns kommando i `scripts/agentprofil.py` (R9 punkt 9)
- [X] T029 Kommentarerna och docstringarna om Python 3.9 och `/usr/bin/python3` i `scripts/` och
      `tests/unit/` säger 3.12 och R9 punkt 9, och `.github/workflows/ci.yml:5` och `:71` rättas
      efter förgranskningen av e45a52c (rader över 100 tecken, `PYTHONPROV=nej` hoppar också
      över linten) (R9 punkt 9)

---

## Phase 4: Uppstart, formatering av Python, domänens importer och kodhälsan i CLAUDE.md (#38)

**Mål**: `make check` och CI kontrollerar formateringen av Python-filerna med `ruff format`
(R9 punkt 8, #38), arkitekturkontrollen nekar `doman` och `src/gemensamt/` att importera Nodes inbyggda
moduler och npm-paket (R8 punkt 8, #30), och `CLAUDE.md` har ett avsnitt om kodhälsan (#40).

**Klart när**: `make check` är grön på grenen och i CI, och proven i T030 och T033 visar att
kontrollerna stoppar det förbjudna.

- [X] T030 [P] Prov i `tests/unit/test_pythonlint.py` som visar att `make pythonlint` blir röd
      på en påhittad Python-fil som inte är formaterad och grön när den är det, att
      `make format` formaterar den, att en oformaterad Python-fil under `.specify/scripts/` och
      ett oformaterat Python-block i en Markdown-fil inte fäller kontrollen, och att steget
      *Lint för Python* i `.github/workflows/ci.yml` kör `ruff format --check` (R9 punkt 8)
- [X] T031 `[format]` med undantagen i `ruff.toml`, `ruff format --check` i målet `pythonlint`
      och `ruff format` i målet `format` i `Makefile`, och steget i `.github/workflows/ci.yml`
      (R9 punkt 8)
- [X] T032 De befintliga filerna i `tests/unit/` formateras med `make format`, i samma commit
      som T039 (R9 punkt 8)
- [X] T033 [P] Prov i `tests/unit/test_arkitekturkontroll.py` som visar att `make arkitektur`
      blir röd när en fil i `src/<kontext>/doman/` importerar en av Nodes inbyggda moduler med
      och utan `node:` eller ett npm-paket, och grön för samma importer från `tillampning` och
      `adaptrar` och för en typimport (`import type`) i `doman`, och på samma sätt röd när en
      fil i `src/gemensamt/` importerar dem (R8 punkt 8)
- [X] T034 Regeln i `.dependency-cruiser.cjs` och kommentaren högst upp i filen (R8 punkt 8)
- [X] T035 Avsnittet *Kodhälsa (CodeScene)* i `CLAUDE.md` (#40)
- [X] T039 De befintliga filerna i `scripts/` formateras med `make format`, i samma commit som
      T032, och den commiten läggs sedan i `.git-blame-ignore-revs` (R9 punkt 8)

---

## Phase 5: Uppstart, juridik och benchmark (#1, #2)

**Mål**: Beslut med källor om personuppgifter i ljudfilerna, personuppgiftsbiträden och loggar
(#1), och om vilka system som benchmarkas i domänens spec, vem som läser benchmarken och i
vilket format (#2).

**Klart när**: besluten står i `research/` med en rad var i `research.md`, och raderna om juridik
och benchmark i avsnitt B i `docs/uppstartschecklista.md` är avbockade.

Ägarens beslut (2026-12-24): juridiken återanvänder kraven i DJ Piggvars spec (FR-043 med
flera, R25) och integritetssidan på djpiggvar.zappiamo.se. Ett internt beslut räcker, DJ:arna
får ingen egen integritetsinformation. Benchmarken jämför Seratos och Rekordbox
bibliotekshantering (viktig input), Beets, MusicBrainz Picard och Lexicon DJ. Ägaren läser
benchmarken.

Ägarens beslut (2026-12-25, efter agentgranskningen av #42): DJ:arna får informationen i en
README i roten av Drive och en påminnelse om att läsa den (R10 punkt 9).

- [X] T036 Beslut R10 i `specs/001-arbetssatt/research/R10-juridik.md` med källor:
      personuppgifter i taggar och filnamn, personuppgiftsansvarig, personuppgiftsbiträden,
      rättslig grund, loggar och lagringstid, och en rad i `research.md` (#1)
- [X] T037 Beslut R11 i `specs/001-arbetssatt/research/R11-benchmark.md`: systemen, läsaren,
      formatet och strukturen för `specs/<nr>/benchmark.md`, och en rad i `research.md` (#2)
- [X] T038 Raderna om juridik och benchmark i avsnitt B i `docs/uppstartschecklista.md` bockas av
      med datum och hänvisning till R10 och R11 (#1, #2)
- [X] T040 Texten till DJ:arna i `docs/information-till-djs.md` och steget i `docs/drift.md`
      där ägaren lägger den som README i roten av Drive och skickar påminnelsen (R10 punkt 9, #1)

---

## Phase 6: Uppstart, CodeScene i PR:erna (#8)

**Mål**: Varje PR som ändrar kod får en kontroll från CodeScene med grindarna i R12, grindarna
står som kod i repot, och kontrollen är obligatorisk när den är relevant (R12).

**Klart när**: `make check` är grön på grenen och i CI, provet i T041 är grönt, och en påhittad
funktion som bryter en kritisk regel har fått en röd kontroll från CodeScene (T044).

- [X] T041 [P] Prov i `tests/unit/` som visar att `.codescene/custom-quality-gates.json` är giltig
      JSON och har grindarna i R12 punkt 2, påslagna och avslagna som där (R12)
- [X] T042 `.codescene/custom-quality-gates.json` med grindarna i R12 punkt 2 (R12)
- [X] T043 Ägaren slår på PR-integrationen för projektet i CodeScene. Kontrollens namn och hur
      den beter sig på en PR utan kod skrivs i R12 punkt 3 och i `docs/drift.md` (R12)
- [X] T044 Kontrollen blir obligatorisk enligt R12 punkt 3, med ett prov där en påhittad funktion
      som bryter en kritisk regel får en röd kontroll från CodeScene (R12)
- [X] T045 Beslut R12, raden i `docs/drift.md` och checklistans rad om CodeScene i
      `docs/uppstartschecklista.md` (R12)

---

## Phase 7: Uppstart, GCP-projekt för test och prod och budgetlarm (#14)

**Mål**: Loggarnas förvalda plats är `europe-north2` för organisationen, projekten för test och
prod finns, och en budget på 10 kr per månad larmar vid 50 % och 100 % till en gruppadress som
har provats utifrån (R1, R13, constitution VII).

**Klart när**: engångsstegen står med datum och vem i `docs/drift.md`, budgeten är skapad med
`tofu apply` från `infra/fakturering/`, `make check` kör OpenTofus prov lokalt och i CI, och
raden "Budgetlarm skapat" i `docs/uppstartschecklista.md` är avbockad.

Ägarens beslut (2026-12-25): OpenTofu, en state-bucket per projekt, en gemensam budget för
båda projekten och larm till en gruppadress (R13).

- [X] T053 Beslut R13 i `specs/001-arbetssatt/research/R13-infrastruktur-som-kod.md` och en
      rad i `research.md` (#14)
- [X] T054 Engångsstegen i R13 punkt 3 i `docs/drift.md`, avsnitt 1, utförda med gcloud och
      loggade med datum och vem, utan id. Bucketarna med de inställningar som R13 punkt 2 anger (#14)
- [X] T055 Prov i `tests/infra/fakturering/` med `tofu test` och mockad provider:
      budgetens belopp, valuta, gränser, projektfilter och mejlkanal (R13 punkt 4, 5 och 7),
      ett prov på att git ignorerar `*.tfvars` och `*.backend.hcl` under `infra/`
      (R13 punkt 6) och ett prov på att `make check` faller på en felformaterad fil under
      `infra/` (R13 punkt 7). Proven är röda innan T056 (#14)
- [X] T056 Rotmodulen `infra/fakturering/` med låsta versioner och `.terraform.lock.hcl`, en
      exempelfil för variablerna utan riktiga värden, och raderna i `.gitignore` (R13 punkt 1, 4–6).
      Huvudagenten skriver modulen (undantaget för infrastruktur som kod) (#14)
- [X] T057 `make check` kör `tofu fmt -check`, `tofu validate` och `tofu test
      -test-directory=…` för `infra/`, med `tofu test` under `scripts/tidsgrans.py`, och ett
      mål som kontrollerar att `tofu` finns i lägst version 1.13.13 i `install` och `check`. CI
      installerar OpenTofu 1.13.13 med `opentofu/setup-opentofu` v2.0.2, låst med SHA, och
      sandlådans nätverk släpper fram providerns värdar (R13 punkt 1 och 7) (#14)
- [X] T058 Gruppadressen provad med ett mejl utifrån, därefter budgeten skapad med
      `tofu apply`, och avsnitt 1 och 4 i `docs/drift.md` och raden "Budgetlarm skapat" i
      `docs/uppstartschecklista.md` avbockade med datum (R13 punkt 4 och 5) (#14)

---

## Phase 8: Uppstart, täckning och scenariomärkning (#11)

**Mål**: `make check` kör täckningsgrinden och kravmatrisens grind, domänlagret i `src/*/doman/`
kräver 100 % grentäckning och Vitest-testernas märkning av scenarier läses av en adapter
(constitution II, R9 punkt 7, #11).

**Klart när**: `make check` är grön på grenen och i CI, proven i T046–T048 visar att grindarna
stoppar det förbjudna, och kommentaren med måtten i PR:en visar täckningen och kravmatrisen.

- [X] T046 [P] Prov i `tests/unit/test_typescript_tester.py` för
      `scripts/adaptrar/typescript_tester.py`: JSON i formatet
      för testerna i `docs/grindar.md`, med nivån ur katalogen under `tests/`, testets namn,
      märkningen ur `// scenario: 001 us1_s1` på raden ovanför `test(…)` eller `it(…)`, ett test
      utan kommentar utan märkning, namnet utan omgivande `describe(…)`, och en kommentar som
      inte följs av ett test och ett märkt test vars namn är en template-sträng med `${` bland
      `fel` (R9 punkt 7)
- [X] T047 [P] Prov i `tests/unit/test_tackning.py` som visar att `scripts/tackningsgrind.py` blir
      röd och nämner filen när en fil under `src/*/doman/` har en gren som inte körs med grindens
      nivåer, och grön när alla grenar körs, när filen saknar grenar och när den okörda grenen
      ligger utanför domänlagret (R9 punkt 7)
- [X] T048 [P] Prov i `tests/unit/` som visar att `make check` blir röd på ett påhittat projekt
      med en okörd gren i domänlagret och med ett Vitest-test vars märkning inte stämmer med
      namnet, och att `config/grindar.json` har avsnitten `tackning` och `kravmatris`
      (R9 punkt 7)
- [X] T049 `scripts/adaptrar/typescript_tester.py`, bara standardbiblioteket (R9 punkt 7)
- [X] T050 Nyckeln `krav` i avsnittet `tackning`, läst i `scripts/tackning.py` och prövad i
      `scripts/tackningsgrind.py` (R9 punkt 7)
- [X] T051 Avsnitten `tackning` och `kravmatris` i `config/grindar.json`,
      `config/kravmatris-baslinje.json` skriven med `make kravmatrisbaslinje`, `tackningsgrind`
      och `kravmatrisgrind` i målet `check` i `Makefile`, och `tackningsgrind` som hoppar över
      med ett meddelande när `src/` saknas (R9 punkt 7)
- [X] T052 `docs/grindar.md`: Vitest-raden i tabellen över adaptrar, nyckeln `krav` och
      raden för täckningsgrinden, och checklistans rad om täckning i
      `docs/uppstartschecklista.md` (R9 punkt 7)

---

## Phase 9: Uppstart, drift och CI-driftsättning (#63)

**Mål**: jobbets tjänstekonto finns i test och prod utan nycklar, är medlem med rollen
*Innehållshanterare* i sin miljös delade enhet, och det är provat att rollen får flytta men
inte radera för gott och att nycklar inte kan skapas (R1, R14, constitution VI–VIII). En merge
till `main` driftsätter med OIDC till test, kör röktestet och driftsätter sedan till prod (R15,
R23).

**Klart när** (#15): `make check` kör proven för `infra/sortering/` lokalt och i CI,
tjänstekontot är skapat med `tofu apply` i båda miljöerna, engångsstegen och provet står med
datum och vem i `docs/drift.md`, och raden "Drift utan nyckelfiler" i
`docs/uppstartschecklista.md` är avbockad.

Ägarens beslut (2026-12-27): `infra/sortering/` skapas nu och T064 bygger vidare på den,
policyn kontrolleras och loggas men skrivs inte som kod, rollen *Innehållshanterare* godtas
trots att den får lägga i papperskorgen, och den delade testenheten skapas i #15 (R14).

- [X] T138 Beslut R14 i `specs/001-arbetssatt/research/R14-drift-utan-nyckelfiler.md`, en rad i
      `research.md`, och T061 och T064 i `specs/002-sortering/tasks.md` hänvisar till att
      modulen och kontot finns (#15)
- [X] T139 Prov i `tests/infra/sortering/` med `tofu test` och mockad provider: tjänstekontot
      `sortering-jobb` i miljöns projekt, och `iam.googleapis.com` och `drive.googleapis.com`
      påslagna utan att stängas av vid `destroy` och före kontot (R14 punkt 1), och ett prov i `tests/unit/` som visar att ingen fil under
      `infra/` har resursen `google_service_account_key` och att provet blir rött på en
      påhittad modul som har den (R14 punkt 1 och 2). Proven är röda innan T140 (#15)
- [X] T140 Rotmodulen `infra/sortering/` med låsta versioner och `.terraform.lock.hcl`, en
      backend per miljö och exempelfilerna för variablerna och backenden utan riktiga värden
      (R13 punkt 1 och 6, R14 punkt 1). Huvudagenten skriver modulen (undantaget för
      infrastruktur som kod) (#15)
- [X] T141 Engångsstegen efter ägarens ja, i `docs/drift.md`, avsnitt 1 och 5, med datum och
      vem, utan id:
      policyn kontrollerad (R14 punkt 3), `tofu apply` i test och prod, och kontona tillagda
      som *Innehållshanterare* i *Musiksortering testmiljö* och i den riktiga enheten, med vad
      Drive krävde för externa medlemmar (R14 punkt 5 och 6) (#15)
- [X] T142 Provet i R14 punkt 7 i testmiljön efter ägarens ja, loggat i `docs/drift.md`: mapp,
      uppladdning, flytt och papperskorg tillåtna, radering för gott och en ny nyckel nekade,
      och den tillfälliga rollen borttagen och kontrollerad (#15)
- [X] T143 Raden "Drift utan nyckelfiler" i `docs/uppstartschecklista.md` avbockad med datum,
      "Inte kontrollerat" i R22 i spec 002 och raden om den delade enheten i
      `specs/002-sortering/contracts/jobbet.md` uppdaterade med rollen och provet (R14 punkt 4) (#15)
- [X] T144 Den riktiga enheten flyttad från en delad mapp i ägarens Min enhet till en delad enhet,
      DJ-gruppens roll satt, README i roten och stegen loggade i `docs/drift.md`. Påminnelsen
      till DJ:arna om README och kontrollen av mapparna mot `contracts/jobbet.md` hör till #79
      (R14 punkt 5 och 8, R10 punkt 9, ägarens önskemål 2026-12-28) (#15)

**Klart när** (#16): `make check` kör proven för `infra/ci/` och för arbetsflödet lokalt och i
CI, identiteten är skapad med `tofu apply` i båda miljöerna, en tom ändring har gått genom test
och prod med `driftsatt.yml`, provet av det förbjudna och engångsstegen står med datum och vem
i `docs/drift.md`, och raden "CI-driftsättning och OIDC" i `docs/uppstartschecklista.md` är
avbockad.

Ägarens beslut (2026-12-28): en egen rotmodul `infra/ci/` som bara ägaren kör, en pool per
projekt, ett tjänstekonto för driftsättningen som CI tar identiteten för (väg B, eftersom Cloud
Run inte stöder direkt åtkomst), villkor på repots och organisationens id, `main` och miljön,
GitHub-miljöerna `test` och `prod` utan godkännande, bara de roller som en tom `apply` för
`infra/sortering/` behöver, och driftsättning vid varje push till `main` (R15).

- [X] T145 Beslut R15 i `specs/001-arbetssatt/research/R15-ci-driftsattning-oidc.md` och en rad
      i `research.md` (#16)
- [X] T146 Prov i `tests/infra/ci/` med `tofu test` och mockad provider: poolen och providern
      `github` med GitHubs utfärdare, mappningen och villkoret på `repository_owner_id`,
      `repository_id`, `refs/heads/main` och miljön, API:erna `sts` och `iamcredentials` utan
      att stängas av vid `destroy`, kontot `sortering-ci` med `workloadIdentityUser` för
      `principalSet` med repots id, och kontots roller enligt R15 punkt 7 och inga andra,
      med villkoret på state-bucketen (R15 punkt 2–5 och 7). Villkoret prövas del för del: fel organisation, fel repo, en annan gren
      än `main` och fel miljö ger var för sig falskt (R15 punkt 10). Prov i `tests/unit/` för
      `.github/workflows/driftsatt.yml`: bara push till `main`, inget `pull_request` eller
      `pull_request_target`, `id-token: write` bara i jobben `test` och `prod`, `prod` efter
      `test`, miljöerna, `concurrency` utan `cancel-in-progress`, `timeout-minutes` på varje
      jobb, SHA-låsta actions, `tofu_version` samma som i `ci.yml` och utcheckning utan sparad
      token (R15 punkt 6 och 8, R7 punkt 5).
      Proven är röda innan T147 och T148 (#16)
- [X] T147 Rotmodulen `infra/ci/` med låsta versioner och `.terraform.lock.hcl`, en backend per
      miljö med prefixet `ci` och exempelfilerna för variablerna och backenden utan riktiga
      värden (R15 punkt 2–5 och 7, R13 punkt 1 och 6). Huvudagenten skriver modulen
      (undantaget för infrastruktur som kod) (#16)
- [X] T148 `.github/workflows/driftsatt.yml`: inloggning med `google-github-actions/auth` och
      kontot från miljöns variabler, `tofu init`, `plan` och `apply` med den sparade planen för
      `infra/sortering/` i test och sedan prod (R15 punkt 1, 6 och 8) (#16)
- [X] T149 Engångsstegen efter ägarens ja, i `docs/drift.md`, avsnitt 1 och 3, med datum och
      vem, utan id: `tofu apply` för `infra/ci/` i test och prod, actionen bland organisationens
      tillåtna, och miljöerna `test` och `prod` med variablerna och grenpolicyn `main`, som
      ersätter raden "Repo-variabler för OIDC" (R15 punkt 6 och 9) (#16)
- [X] T150 Provet i R15 punkt 10 efter ägarens ja, loggat i `docs/drift.md`: den tomma ändringen
      genom test och prod, en annan gren än `main` utan miljö nekad av villkoret, samma gren med
      miljön `test` stoppad av GitHub, test-kontot nekat under `ci/` i state-bucketen med den
      tillfälliga rollen borttagen och kontrollerad, och det tillfälliga arbetsflödet och grenen
      borttagna (#16)
- [X] T151 Raden "CI-driftsättning och OIDC" i `docs/uppstartschecklista.md` avbockad med datum
      (#16)

**Klart när** (#85): `make check` kör proven för maskeringen, en ny logg från `driftsatt.yml`
visar inte miljöns identifierare, och variablerna och de gamla loggarna är borttagna med datum
och vem i `docs/drift.md`.

Ägarens beslut (2026-12-28): #85 tas före #17. Hemligheterna läggs in av ägaren före mergen,
variablerna tas bort först när en driftsättning har gått igenom, projektets nummer maskeras i
ett eget steg, och loggarna från de tre körningarna före #85 raderas när den nya loggen är
kontrollerad (R7 punkt 3, R15 punkt 6).

- [X] T154 Prov i `tests/unit/test_driftsattning.py`: `driftsatt.yml` läser inga `vars`, och
      jobben `test` och `prod` läser alla fyra identifierarna ur `secrets`. Första steget i båda
      jobben maskerar projektets nummer med `::add-mask::` före alla andra steg. Provet kör
      stegets skript med ett påhittat providernamn: rätt nummer maskeras, och ett tomt eller
      felformat namn stoppar jobbet utan att värdet skrivs ut (R15 punkt 6).
      Proven är röda innan T155 (#85)
- [X] T155 `.github/workflows/driftsatt.yml` med miljöhemligheterna och steget som maskerar
      projektets nummer, i `test` och `prod` (R15 punkt 6) (#85)
- [X] T156 Efter mergen, loggat i `docs/drift.md`, avsnitt 3: den nya loggen kontrollerad utan
      att värdena skrivs ut, de fyra variablerna borttagna i båda miljöerna och loggarna från de
      tre körningarna före #85 raderade (R15 punkt 6) (#85)
- [X] T157 Konstitutionen 1.0.1: miljöns identifierare som miljöhemligheter och undantaget från
      rotation, och R13 punkt 6 rättad (R7 punkt 3, R15 punkt 6) (#89)

**Klart när** (#17): `make check` är grön, `driftsatt.yml` kör röktestet mellan test och prod,
medlemskapet och miljöhemligheten är på plats med datum och vem i `docs/drift.md`, och den första
körningen efter mergen har gått genom test, röktestet och prod. Dess utfall skrivs i #17.

Ägarens beslut (2026-12-29): röktestet växer i tre steg och provar nu inloggningen och Drive utan
jobbet, `sortering-ci` i test är den som lägger filen, röktestet är ett eget jobb, beviset visar
inga id, och #17 stängs med den här PR:en (R23).

- [X] T158 Beslut R23 i `specs/001-arbetssatt/research/R23-testmiljon-och-roktestet.md`, en rad i
      `research.md`, R14 och R15 rättade, och uppgifterna för PR B i `specs/002-sortering/tasks.md`
      (T065, T082, T163 och T164) (huvudagenten) (#17)
- [X] T159 Röktestet i `tests/rok/` (R23 punkt 1, 6, 7 och 8), och prov i `tests/unit/`:
      jobbet `roktest` i miljön `test`, efter `test` och före `prod`, utan villkor som släpper
      förbi prod efter ett rött röktest, `id-token: write` i bara tre jobb, maskeringen först,
      paketen före inloggningen, token med bara Drive-scopet och bara i röktestets steg, inga
      uppgifter i en fil och beviset som artefakt (R23 punkt 3–5 och 7), och att `make rok` har en
      total tidsgräns, inte ingår i `make check` och fallerar utan token eller enhetens id, utan
      att skriva ut värdena (R23 punkt 7 och 8). Proven är röda innan T160 (#17)
- [X] T160 Jobbet `roktest` i `.github/workflows/driftsatt.yml` och `make rok` i `Makefile`
      (R23 punkt 3–5, 7 och 8) (#17)
- [X] T161 Engångsstegen efter ägarens ja och före mergen, i `docs/drift.md`, avsnitt 3 och 5,
      med datum och vem, utan id: `sortering-ci` i test som *Innehållshanterare* i *Musiksortering
      testmiljö*, och miljöhemligheten `DELAD_ENHET` i `test` (R23 punkt 2, 5 och 9) (#17)
- [X] T162 Raden om den tomma ändringens körning från #16 i loggen i `docs/drift.md`, och raden
      "Testmiljö planerad" i `docs/uppstartschecklista.md` avbockad med datum (huvudagenten) (#17)

---

## Phase 10: Uppstart, snabbare tester (#100)

**Mål**: hookarnas Python-prov körs parallellt lokalt och i CI, och en ändring som bara rör
dokument har ett eget, snabbt mål (R9 punkt 10). Infrastrukturens rotmoduler kontrolleras
samtidigt, och `make check` blir grön i agentens sandlåda (R9 punkt 11). Svaga prov stärks och
dyra prov delar kopior (R9 punkt 12).

**Klart när**: `make check` är grön flera gånger i rad, också under last, lika många prov körs
som förut, täckningen och kravmatrisen är inte sämre än baslinjen, och tiderna efter ändringen
står i R9 punkt 10, 11 och 12. Varje stärkt eller sammanslaget prov faller vid ett avsiktligt fel.

- [X] T173 Beslutet i R9 punkt 10 och uppgifterna, raden om `make check-dok` i `CLAUDE.md`, och
      tiderna efter ändringen med provet i agentens sandlåda (huvudagenten) (#100)
- [X] T174 Prov i `tests/unit/`: `make pythonprov` kör proven med `pytest-xdist` i den låsta
      versionen, med halva antalet kärnor och minst 2 arbetare, `ARBETARE` ändrar antalet, och
      tidsgränsen på 180 s är kvar; `Makefile` och `ci.yml` låser samma versioner av pytest,
      pyyaml och pytest-xdist, och steget i `ci.yml` har `-n auto`; Vitests cache i en kopia av
      projektet hamnar i kopian och inte i de delade `node_modules`; `make check-dok` kör
      kravmatrisens grind och fallerar vid ett dubbelt uppgifts-id. Proven som kör `make check` i
      en kopia sätter `ARBETARE=0`. De nya proven är röda innan T175 och T176 (R9 punkt 10) (#100)
- [X] T175 `pytest-xdist` och `ARBETARE` i `Makefile`, `-n auto` i jobbet *verktyg* i `ci.yml`, och
      Vitests cache i projektets katalog med raden i `.gitignore` (R9 punkt 10) (#100)
- [X] T176 `make check-dok` i `Makefile` (R9 punkt 10) (#100)
- [X] T178 Beslutet i R9 punkt 11, uppgifterna, och `docs/autonomt.md` om Node, cachen och
      infrakontrollen i sandlådan (huvudagenten) (#100, #104)
- [X] T179 Prov i `tests/unit/`: med en falsk `tofu` kör `make infrakontroll` rotmodulerna
      samtidigt, blir röd när en modul faller i `init`, `validate` eller `test` och kör ändå klart
      de andra, skriver utskriften samlad per modul, avbryter en modul som överskrider sin gräns,
      lämnar ingen process kvar vid Ctrl-C eller SIGTERM,
      kör proven i varje katalog under `tests/infra/`, och använder `~/.cache/opentofu-providers`
      om `TF_PLUGIN_CACHE_DIR` inte är satt; `scripts/infrakontroll.py` och
      `scripts/tidsgrans.py` är skyddade i en autonom session. Röda innan T180 (R9 punkt 11) (#100)
- [X] T180 `scripts/infrakontroll.py`, målet `infrakontroll` och cachen i `Makefile`, och skriptet
      och `scripts/tidsgrans.py` i `KARNANS_FILER` i `scripts/agentskyddat.py` (R9 punkt 11) (#100)
- [X] T181 Prov i `tests/unit/`: starten ger profilen Nodes rot och lägger dess `bin/` först i
      PATH, och startar ingen session när roten inte är en versionskatalog eller versionen inte
      är den i `.nvmrc`; profilen ger läsrätt bara till roten och cachen, sockets bara i
      sessionens katalog och avvisar en för lång sökväg; i en riktig sandlåda går Nodes rot att
      läsa men inte att skriva i, katalogen ovanför inte att läsa, cachen inte att skriva i, och
      en socket bara att öppna i sessionens katalog; nono-proven hoppas över i nono, men inte när
      bara variabeln är satt eller bara kärnan svarar ja. Röda innan T182 (R9 punkt 11) (#104)
- [X] T182 Node, cachen, sockets och OpenTofus inställning i `scripts/agentprofil.py` och
      `agent/start.sh` (R9 punkt 11) (#104)
- [X] T183 `make check` provad i agentens sandlåda, och tiderna efter ändringen i R9 punkt 11
      (huvudagenten) (#100, #104)
- [X] T186 Starkare prov för skydden i `tests/unit/test_agarens_godkannande.py`,
      `test_konflikter.py`, `test_agentskydd.py` och `test_subagentskydd.py`: villkoren
      och kommandona i ägarens lista har prov som faller när de tas bort, och anropen till GitHub
      prövas med ett påhittat `gh` (R9 punkt 12) (#100)
- [X] T187 Starkare prov för taggarna och konfigurationen i `tests/integration/sortering/` och
      `tests/unit/sortering/`: ID3v2.2, genren `gnre`, `.aac` i en MP4-behållare och ändelsen
      `.aif`, och i konfigurationen timmarna 10–23 och värdet 0 (R9 punkt 12) (#100)
- [X] T188 `test_tofuversion.py` läser `versions.tf` i varje rotmodul, `test_arkitekturkontroll.py`
      kontrollerar vilken regel som bröts, `test_agentstopp.py` väntar på händelsen i stället för
      en kort tid, och `test_matt_i_ci.py` läser stegen som YAML (R9 punkt 12) (#100)
- [X] T189 En gemensam hjälpfunktion i `tests/hjalp/` för kopian av projektet, en delad kopia i
      `test_containertaggen.py`, och ett prov i stället för två för samma tabell i
      `test_uppgifter.py`, med alla fall kvar (beror på T188) (R9 punkt 12) (#100)
- [X] T190 Samma försök i färre sandlådor i `test_overkataloger_i_sandladan.py`, med alla fall kvar
      (R9 punkt 12) (#100)
- [X] T192 Beslutet i R9 punkt 12, uppgifterna, och tiden för Python-proven före och efter
      (huvudagenten) (#100)

## Phase 11: Uppstart, genreredigeraren i repot (#122)

**Mål**: terminal-appen som ändrar genre, titel och artist i lokala ljudfiler ligger i repot med
låsta beroenden, riktiga prov och en egen licens (R25).

**Klart när**: `make check` kör verktygets prov och är grön, `genre` går att installera från en klon
av `main`, och ägaren har sett att cue points finns kvar i Serato efter en ändring.

- [X] T210 Beslutet i R25, licensen i R1 och avsnittet i `README.md` (huvudagenten) (#122)
- [X] T211 Prov i `tests/genreredigerare/` för det som R25 punkt 7 räknar upp, i stället för
      `verktyg/genreredigerare/prova.py`, med påhittade ljudfiler som ligger i repot. Koden finns
      redan, så varje grupp av prov visas röd mot en enkel mutation. Tills T213 är klar körs proven
      med `--with` och versionerna i R25 (#122)
- [X] T212 Prov för `make genrer`, `make genreprov` och dess plats i `make check` och `ci.yml`,
      för låsningen och Dependabot, och för installationen i en tillfällig hemkatalog. Röda innan
      T213 (R25 punkt 3–6) (#122)
- [X] T213 `pyproject.toml`, `uv.lock` och `COPYING` i `verktyg/genreredigerare/`, installationen,
      målen i `Makefile`, steget i `ci.yml` och ekosystemet `uv` i `.github/dependabot.yml`
      (R25 punkt 2–6) (#122)
- [X] T214 Verktygets kod utan fynd från ruff och med kodhälsa 10,0, och `prova.py` borttagen (#122)
- [X] T215 Ändra genren på en kopia av en låt med cue points, och kontrollera i Serato att de finns
      kvar. Rekordbox ingår inte (ägarens beslut 2027-01-01) (ägaren) (R25) (#122)
- [X] T216 Rättelserna efter förgranskningen av #135, med prov som är röda först: valet med musen,
      kopian när återställningen misslyckas, låtar med flera genrer, Ctrl+Q under skrivning och ett
      ångra som misslyckas för några filer (R25 punkt 7) (#122)

## Phase 12: Uppstart, Dependabot och actions på Node.js 24 (#3)

**Mål**: Dependabots PR:er har regler, alla actions kör på Node.js 24 och OpenTofus provider bevakas
(R27).

**Klart när**: `make check` och CI är gröna utan varningen om Node.js 20, och *Bocka av* och
driftsättningen är gröna efter mergen.

- [X] T230 Beslutet i R27, reglerna i `CLAUDE.md` och raden om #7 i `docs/drift.md` (huvudagenten) (#3)
- [X] T231 Prov, röda innan T232: varje action i arbetsflödena kör på Node.js 24 (projektmallens
      `tests/unit/test_actions_node24.py` med det här repots actions), och `.github/dependabot.yml`
      följer R27 punkt 3 och 4. Provet av basbildens spärr i `tests/unit/test_containern.py`
      jämförs med npm i stället för `github-actions` (R27 punkt 2–4) (#3)
- [X] T232 Actions i alla arbetsflöden enligt tabellen i R27 punkt 2, och `.github/dependabot.yml`
      med kommentarerna enligt R27 punkt 3 och 4 (#3)

## Phase 13: Uppstart, installationen av genreredigeraren för DJ:arna (#149)

**Mål**: en DJ installerar genreredigeraren med en rad i Terminal och startar den med en ikon
(R25 punkt 8).

**Klart när**: `make check` är grön, raden i README fungerar från `main`, och ikonen är provad med ett
dubbelklick i Finder.

- [ ] T236 Beslutet i R25 punkt 8, avsnittet i `README.md` och texten i `docs/information-till-djs.md`
      (huvudagenten) (#149)
- [ ] T237 Prov för `installera.sh` och ikonen i en tillfällig hemkatalog, med falska `curl`, `uv` och
      `uname`, så att de går utan nät och i CI på Linux. Röda innan T238 (R25 punkt 8) (#149)
- [ ] T238 `verktyg/genreredigerare/installera.sh` (R25 punkt 8) (beror på T237) (#149)
- [ ] T239 Efter mergen: raden i README körd från `main`, ikonen provad med ett dubbelklick i Finder
      och texten kopierad till README i den delade enheten, med datum i `docs/drift.md` (ägaren,
      huvudagenten) (#149)
