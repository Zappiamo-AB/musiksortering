# R9. Verktygskedjan för TypeScript (2026-12-22)

Del av [research för 001-arbetssatt](../research.md).

**Bakgrund**: Domänkoden är TypeScript på Node.js 24 (R1). Constitution III kräver lint,
formatering och strikt typkontroll utan varningar, II kräver en total tidsgräns på varje
testkörning och VII låsta beroenden bakom `make install`. Beroenden läggs bara till med
motivering (III). Issue #9.

**Beslut** (ägarens beslut 2026-12-22):

1. **Node.js 24** står i `.nvmrc`. Ägaren byter version med nvm (nvm.fish) och CI läser samma
   fil med `actions/setup-node` (`node-version-file`). Node, `python3` och `uv`
   (för hookarnas Python-prov, se `docs/uppstartschecklista.md`) är det enda som installeras
   utanför projektet.
2. **npm** med `package-lock.json` och `npm ci`. Alla versioner är exakta (`--save-exact`).
   Verktygen körs med `npx --no-install`, som aldrig hämtar paket. Dependabot får ekosystemet
   `npm` med samma cooldown (sju dagar) som `github-actions`.
3. **Beroendena nu**, de som varje rad kod behöver. En version väljs bara om den har funnits i
   sju dagar, som i Dependabots cooldown.

   | Paket | Version | Skäl |
   |-------|---------|------|
   | `typescript` | 6.0.3 | Språket och den strikta typkontrollen (`tsc --noEmit`) |
   | `@types/node` | 24.19.5 | Typerna för Node 24 |
   | `vitest` | 5.1.2 | Testerna (R1) |
   | `@vitest/coverage-v8` | 5.1.2 | Täckningen med grenar som LCOV per nivå (R8) |
   | `eslint` | 10.17.0 | Lint (III) |
   | `typescript-eslint` | 8.76.0 | Regler som läser typerna |
   | `prettier` | 3.10.3 | Formateringen, kontrolleras med `--check` |

   Med arkitekturkontrollen och arkitekturgrinden (#10, R8 punkt 8, kontrollerat 2026-12-23
   med `npm view <paket> time`):

   | Paket | Version | Skäl |
   |-------|---------|------|
   | `dependency-cruiser` | 18.9.1 | Lagerreglerna, de publicerade modulerna och cyklerna (constitution IV) |
   | `jscpd` | 5.4.3 | Dubbletterna i arkitekturgrinden. 5.4.4 (2026-12-17) var yngre än sju dagar |
4. **Testerna** ligger i `tests/<niva>/` (`unit`, `integration`, `e2e`) som `*.test.ts`, bredvid
   hookarnas Python-prov i `tests/unit/`. `.claude/omraden.json` (`tests/**`) täcker dem redan.
   Nivåer utan tester ännu körs med `--passWithNoTests` till första skivan. Inga påhittade
   exempeltester.
5. **Tidsgränserna**:

   | Vad | Gräns |
   |-----|-------|
   | Ett Vitest-test | 5 s (`testTimeout`) |
   | En Vitest-hook | 10 s (`hookTimeout`) |
   | `make test` (unit och integration) totalt | 120 s |
   | `make e2e` totalt | 300 s |
   | Hookarnas Python-prov totalt | 180 s (36 s på `main` 2026-12-22) |

   macOS saknar GNU `timeout`, så den totala gränsen sätts av `scripts/tidsgrans.py` med bara
   standardbiblioteket. Den avbryter hela processgruppen, som `scripts/agentstopp.py`.
6. **Hookarnas Python-prov** körs av `make check` lokalt, med samma låsta versioner som CI
   (`uv run --no-project --with pytest==8.4.2 --with pyyaml==6.0.4`, sedan 2026-12-30 också med
   `pytest-xdist`, se punkt 10). I CI kör jobbet
   *verktyg* dem redan, så *Projektets kontroller* hoppar över dem. Ingen `pyproject.toml`.
   Proven för verktygskedjan (T001) kör `make check` och behöver Node, så jobbet *verktyg* får
   också Node från `.nvmrc` och `npm ci`.
7. **Grindarnas mål** i `Makefile` följer `docs/grindar.md` men står utanför `check` tills
   `config/grindar.json` finns (#10, #11).
   - **Täckningen och kravmatrisen** (ägarens beslut 2026-12-25, #11): `make check` kör
     `tackningsgrind` och `kravmatrisgrind` efter `test`. `config/grindar.json` får avsnitten
     `tackning` (data `.tackning`, nivåerna unit, integration och e2e, grindens nivåer unit och
     integration, källan `src`) och `kravmatris`.
   - **Märkningen i Vitest**: ett test som hör till ett acceptansscenario har kommentaren
     `// scenario: 001 us1_s1` på raden direkt ovanför `test(…)` eller `it(…)`, och scenariots
     id i testets namn (`"us1_s1: …"`). Kravmatrisens grind kontrollerar att de stämmer, som
     för Python. Adaptern `scripts/adaptrar/typescript_tester.py` är Python med bara
     standardbiblioteket och läser `tests/**/*.test.ts` som text. Testets namn är strängen i
     `test(…)` eller `it(…)` utan omgivande `describe(…)`. Ett märkt test vars namn är en
     template-sträng med `${` hamnar bland `fel`. Adaptern läser bara en märkning per test, så två
     märkningsrader i följd hamnar också bland `fel` (förgranskningen av #48). Adaptern läser inga
     bevis (`bevis` är tom), eftersom bevis är skärmbilder från en webbvy (constitution II).
   - **Domänlagret** (constitution II): varje fil under `src/*/doman/` ska ha 100 %
     grentäckning (`BRDA`) med grindens nivåer tillsammans. En fil utan grenar godkänns.
     Kravet står som nyckeln `krav` i avsnittet `tackning`
     (`[{"filer": "src/*/doman/", "grenar": 100}]`), och täckningsgrinden fallerar och nämner
     filen när kravet inte nås. Adaptrarnas täckning mäts och visas men har inget krav.
   - **Baslinjerna** (ägarens beslut 2026-12-25, alternativ A): täckningsgrinden räknar aldrig en
     tom täckning som 100 %, och `make tackningsgrind` hoppar därför över med ett meddelande så
     länge `src/` saknas, som `make arkitektur`. Den första PR:en med kod i `src/` skriver
     `config/tackning-baslinje.json` och motiverar den. Kravet på domänlagret gäller från den
     första raden kod. Kravmatrisens grind körs alltid, och dess baslinje är tom tills en spec
     har acceptansscenarier.
   - **E2E**: `make e2e` mäter täckningen för e2e, och CI kör den efter `make check` och före
     måtten i PR:en (T153 i spec 002, ägarens beslut 2026-12-28, i stället för med #17).
   - Täckningen för frontend tas med när en webbvy tillkommer. Ändringen i täckningsgrinden förs
     tillbaka till projektmallen som en lärdom.

8. **Lint för Python** (ägarens beslut 2026-12-24, #35): ruff 0.17.8, låst som pytest
   (`uv run --no-project --with ruff==0.17.8`), med ruffs standardregler och radlängd 100 i
   `ruff.toml`. Standardreglerna är förvalet i just den versionen (bland annat E, F, I, UP, B,
   EXE, ISC och FLY), så en ny version kan ge nya fynd. Regeln för radlängd (E501) är inte en
   standardregel och väljs till uttryckligen. `make pythonlint` lintar alla Python-filer i
   repot, och `make check` kör målet på samma villkor som `pythonprov`. I CI kör jobbet
   *verktyg* linten, eftersom det redan har `uv`. Dependabot följer inte versionen, precis som
   pytest.
   - **Formateringen** (ägarens beslut 2026-12-24, #38): `make pythonlint` kör också
     `ruff format --check`, med samma version och radlängd, och `make format` formaterar
     Python-filerna med `ruff format`. Steget *Lint för Python* i jobbet *verktyg* kör båda.
     `ruff.toml` undantar Markdown-filerna (ruff formaterar annars Python-blocken i dem, också
     i `CLAUDE.md` och konstitutionen) och `.specify/scripts/`, som kommer från Spec Kit och
     ska kunna bytas ut vid en uppgradering utan konflikter. Linten gäller fortfarande alla
     Python-filer. Commiten som formaterar de befintliga filerna står i
     `.git-blame-ignore-revs`.
9. **Python 3.12 eller nyare** för arbetssättets skript och hookar (ägarens beslut 2026-12-24,
   #35). Kravet på macOS `/usr/bin/python3` (3.9) släpps, utan undantag: 3.9 får inga
   säkerhetsrättelser, löftet kontrollerades inte i CI och var redan brutet
   (`scripts/uppgifter.py` och `scripts/konflikter.py` gick inte att läsa in med 3.9).
   - `python3` först i PATH ska vara 3.12 eller nyare. `make install` och `make check`
     kontrollerar det först och stannar med ett fel som säger vad som saknas.
   - `ruff.toml` har `target-version = "py312"`.
   - Den autonoma sessionen anropar tolken med fast sökväg: starten (`agent/start.sh`,
     `agent/i_sandladan.sh`), hookarna som `scripts/agentskydd.py` skriver till sessionen och
     proxyns `scripts/agenttoken.py` i profilen från `scripts/agentprofil.py`. Sökvägen är
     `/opt/homebrew/bin/python3.12 -E -s` i stället för `/usr/bin/python3`, och starten
     avbryter om den saknas. Den fasta sökvägen och `-E -s` finns kvar så att PATH och
     miljövariabler inte kan byta tolk. Skillnaden mot förut: `/opt/homebrew` ägs av
     användaren, inte av systemet, så skyddet bygger på att sandlådan inte ger sessionen
     skrivrätt där.
   - Projektmallen får samma ändring genom en issue i Zappiamo-AB/projektmall.

10. **Parallella Python-prov och `make check-dok`** (ägarens beslut 2026-12-30, #100: "Ja." till
    rekommendationerna i dialogen). Förlagan är Zappiamo-AB/dj-piggvar#161.
    - **Nytt beroende**: `pytest-xdist` 3.9.0 (MIT, publicerad 2026-12-11), låst som pytest med
      `--with pytest-xdist==3.9.0` i `Makefile` och `ci.yml`. Det drar in `execnet`. Skäl: proven
      i följd tog 137 s av gränsen på 180 s, och 167 s när datorn hade annan last.
    - **Antalet arbetare** i `make pythonprov` är halva antalet kärnor, avrundat nedåt
      och minst 2, så att parallella sessioner får plats. Variabeln `ARBETARE` i `Makefile`
      ändrar det. I CI används `-n auto`, eftersom maskinen bara kör det jobbet.
    - **Nästlade körningar**: ett prov som kör `make check` i en kopia av projektet sätter
      `ARBETARE=0`, så att kopian inte startar egna arbetare.
    - **Vitests cache** ligger i projektets egen katalog och inte i `node_modules`, som kopiorna
      delar genom en symbolisk länk. Undantag: `.vite-temp/`, där Vite skriver den inlästa
      konfigurationen, har en fast sökväg. Filnamnen är unika och filerna tas bort direkt.
    - **`make check-dok`** är för ändringar som bara rör `specs/`, `docs/` och `CLAUDE.md`. Det
      kör `kravmatrisgrind` och provet att uppgifts-id:na är unika i alla specar. CI kör
      fortfarande allt.
    - Tidsgränserna i punkt 5 är oförändrade.
    - **TypeScript-testerna ändras inte**: de tar 2,6 s, och nivåerna samtidigt skulle spara 0,5 s.
    - **Senare**: genomgången av proven (steg 2 i #100) är punkt 12. Rotmodulerna i
      `make infrakontroll` samtidigt och den delade cachen för providers är punkt 11.

    Mätt 2026-12-30 på ägarens dator (28 kärnor), före ändringen:

    | Körning | Tid |
    |---------|-----|
    | `make pythonprov` i följd (2 395 prov) | 137 s |
    | 14 arbetare | 29 s |
    | 28 arbetare (`-n auto`) | 35 s |
    | Två körningar samtidigt, 12 arbetare var | 71 s |
    | `make infrakontroll`, första gången i en worktree och därefter | 53 s och 11 s |
    | `make test` (median av tre) | 2,6 s |
    | CI, steget *Proven för hookarna och skripten* | 109 s |

    Resultatet 2026-12-30, samma dator, med 14 arbetare och 15 nya prov (2 410):

    | Körning | Tid |
    |---------|-----|
    | `make pythonprov` | 28–29 s |
    | Två körningar av `make pythonprov` samtidigt | 73 s, båda gröna |
    | Hela `make check` | 51–52 s |
    | Två körningar av hela `make check` samtidigt, i worktreen och i en klon | 77 s var, båda gröna |
    | `make check-dok` | 0,6 s |
    | CI, steget *Proven för hookarna och skripten* | 42 s |

    Hela `make check` kördes fem gånger efter ändringen, varav två samtidigt, och alla var gröna.
    Täckningen (93,0 %) och kravmatrisen är som baslinjen.

    **Provet i agentens sandlåda** (nono 0.84.0, profilen från `scripts/agentprofil.py` utan
    inloggningarna): xdist startar sina arbetare och 2 337 av 2 410 prov går igenom på 27 s. De 73
    som faller är `test_overkataloger_i_sandladan.py`, som startar nono i nono. De faller också
    utan xdist. Körningen använde en kopia av Node 24 i sessionens katalog, eftersom profilen nekar
    Node under `~/.local/share/nvm`. Utan kopian faller 130 prov. Båda hindren fanns före
    ändringen och gjorde att `make check` inte blev grön i en autonom session på ägarens dator
    (#21). De är lösta i punkt 11 (#104).
11. **Snabbare `make infrakontroll`, och `make check` i agentens sandlåda** (ägarens beslut
    2026-12-30, #100 och #104: "Ja." till förslagen i dialogen). Inget nytt beroende.
    - **Rotmodulerna samtidigt**: `scripts/infrakontroll.py` kör `tofu init`, `tofu validate` och
      `tofu test` i följd för varje rotmodul, och modulerna samtidigt. Utskriften kommer samlad per
      modul, i modulernas ordning, och vid ett avbrott visas det som modulerna har hunnit skriva.
      Målet är rött när någon modul faller, och de andra modulerna körs ändå klart. Gränserna på 120
      s för `init` med `validate` och 120 s för `test` gäller per modul. Skriptet är skyddat i en
      autonom session, som de andra grindarna, och det är också `scripts/tidsgrans.py`, som
      grindarna körs genom.
    - **Delad cache för providers**: `TF_PLUGIN_CACHE_DIR` är `~/.cache/opentofu-providers` om den
      inte redan är satt. `Makefile` skapar katalogen. OpenTofu låser cachen sedan 1.10, så
      parallella sessioner kan dela den.
    - **Node i sandlådan**: starten tar den Node som är först i PATH, följer länkarna till
      installationens rot och ger läsrätt bara till den. Rotens katalog ska heta som en version,
      till exempel `v24.24.0`, som i nvm. Annars, eller när huvudversionen inte är den i klonens `.nvmrc` eller
      Node saknas i PATH, startar ingen session. Rotens `bin/` läggs först i sessionens PATH. Saknar klonen `.nvmrc`
      behöver projektet inte Node, och ingen läsrätt ges.
    - **Providern i sandlådan**: OpenTofu startar providern som en egen process och pratar med den
      genom en unix-socket. Profilen tillåter sockets bara i `<sessionens katalog>/s`, och
      `PLUGIN_UNIX_SOCKET_DIR` pekar dit. Namnet är kort för att macOS tillåter högst 104 byte i
      en sockets sökväg. Providern döper sin socket till `plugin` och högst 10 siffror, så
      sessionens katalog får vara högst 85 byte. Profilen avvisar en som är längre. TCP-portar är
      fortfarande nekade.
    - **Gruppen `node_runtime`** i nonos profil ger redan läsrätt till hela `~/.nvm` och
      `~/.local/share/fnm`. Den snäva läsrätten gäller det som vår profil lägger till, och räcker
      för nvm under `~/.local/share/nvm`. Gruppen ändras inte här.
    - **Cachen i sandlådan** går bara att läsa, så en session kan inte byta ut en provider som
      ägaren sedan kör. Starten skapar katalogen om den saknas, och `make infrakontroll` utanför
      sandlådan fyller den.
    - **`~/.terraform.d`** kan ha inloggningar och är fortfarande stängd. `TF_CLI_CONFIG_FILE`
      pekar på en tom fil i sessionens katalog, så att OpenTofu inte läser den.
    - **nono i nono**: proven som startar nono (`test_overkataloger_i_sandladan.py`,
      `test_node_och_sockets_i_sandladan.py` och två i `test_nono_i_nono.py`) hoppas över bara
      när både `NONO_CAP_FILE` är satt och kärnan (`sandbox_check`) säger att processen är i en
      sandlåda.
      En satt variabel räcker alltså inte för att hoppa över dem.
    - **Alternativ som valdes bort**: läsrätt till hela nvm (släpper in alla versioner och paket
      som är installerade globalt), en kopia av Node per session (100 MB och kopiering vid varje
      start), en skrivbar cache i sessionens katalog (127 MB hämtas i varje session), och att
      hoppa över infrakontrollen i sandlådan (`make check` ska vara samma överallt).

    Mätt 2026-12-30 på ägarens dator, i kopior och före ändringen:

    | Körning | I följd | Samtidigt med delad cache |
    |---------|---------|---------------------------|
    | Varm | 11 s | 6 s |
    | Tom cache | 53 s | 40 s |
    | Första gången i en ny worktree, fylld cache | 53 s | ej mätt som helhet, `init` tar 0,1 s per modul |
    | I sandlådan | röd | 14 s i följd, grön |

    Resultatet 2026-12-30, samma dator:

    | Körning | Tid |
    |---------|-----|
    | `make infrakontroll`, varm | 6,7 s |
    | Tom cache | 21 s |
    | Första gången i en ny worktree, fylld cache | 6,6 s |
    | Hela `make check` i agentens sandlåda | 96 s, grön |

    **Provet i agentens sandlåda** (nono 0.84.0, profilen från `scripts/agentprofil.py` utan
    inloggningarna, en egen klon med worktree): 2 416 prov går igenom, och de 93 som startar nono
    hoppas över. Utanför sandlådan körs alla. En riktig autonom session är inte startad.
12. **Genomgången av proven** (ägarens beslut 2026-12-30, #100: hela listan godkänd). Inget nytt
    beroende, och ingen produktionskod ändras.
    - **Svaga prov stärks**: ett prov är svagt när det är grönt trots ett avsiktligt fel i det som
      det ska pröva. Det gäller proven för skydden, taggarna, konfigurationen, OpenTofus version
      och arkitekturkontrollen. Varje stärkt eller sammanslaget prov provas mot ett avsiktligt fel
      i en kopia och ska falla.
    - **Tid och formuleringar**: ett prov väntar på en händelse i stället för en kort tid, och
      stegen i ett arbetsflöde läses som YAML i stället för som textbitar.
    - **Dyra prov**: prov som kan dela en kopia eller en sandlåda gör det, och kopieringen av
      projektet finns på ett ställe i `tests/hjalp/`. Inga fall försvinner.
    - **Väntan före omförsök i Drive** stod på listan, men proven från #105 fångar redan felet.
    - Hittar ett starkare prov ett fel i koden avgör ägaren innan det rättas.

    Resultatet 2026-12-30 på ägarens dator, med 14 arbetare. Före och efter kördes växelvis i två
    kloner. Tiderna per fil är medianen av tre körningar, och datorn hade annan last:

    | Körning | Före | Efter |
    |---------|------|-------|
    | `test_overkataloger_i_sandladan.py`, klocktid och processortid | 13,5 s och 52 s | 4,5 s och 28 s |
    | `test_containertaggen.py`, klocktid och processortid | 20 s och 60 s | 15 s och 43 s |
    | `test_uppgifter.py`, klocktid och processortid | 4,0 s och 17 s | 4,3 s och 17 s |
    | Hela `make pythonprov`, två körningar | 90 s och 54 s | 60 s och 55 s |
    | Antal prov | 2 536 | 2 550 |

    Hela körningen varierar mer med datorns last än med ändringen, så någon kortare tid för den är
    inte visad. Tabellen i `test_uppgifter.py` prövas en gång per rad i stället för två, vilket ger 13 färre
    prov med samma kontroller. Alla fyra hela körningarna var gröna. Proven hittade inget nytt fel i koden.
    Agentgranskningen påpekade att cron-uttrycket inte klarar en paus som börjar 00:00. Det är
    känt sedan tidigare och avgörs i #102, så inget prov godkänner det klockslaget.
    Täckningen är 93,1 % (baslinjen 93,0 %), och kravmatrisen är som baslinjen.

Underlag, kontrollerat 2026-12-22:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| TypeScript | 7.1.2 är senaste, men typescript-eslint 8.76.0 och 8.77.0 kräver `typescript >=4.8.4 <6.1.0`. 6.0.3 är senaste 6.0 | npm (`npm view typescript-eslint peerDependencies`) |
| Vitest | 5.1.2 kräver Node `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0` | npm |
| ESLint | 10.17.0 kräver Node `^20.19.0 \|\| ^22.13.0 \|\| >=24` | npm |
| Node 24 | v24.24.0 senaste | nodejs.org/dist/index.json |
| Python | Ägarens Mac: `python3` först i PATH är 3.12.3 (Anaconda), `/opt/homebrew/bin/python3.12` är 3.12.16, `/usr/bin/python3` är 3.9.6. CI: `ubuntu-latest` (24.04) har 3.12.3. Ruff med `py312` gav inga nya fynd (2026-12-24) | kontrollerat lokalt, actions/runner-images `images/ubuntu/Ubuntu2404-Readme.md` |
| ruff | 0.17.8 senaste, publicerad 2026-12-17. Standardreglerna och radlängd 100 gav 14 fynd i repot (2026-12-24) | pypi.org/pypi/ruff/json, provkört lokalt |
| Ägarens maskin | nvm.fish finns, Node 24 är inte installerat (`nvm install 24`) | kontrollerat lokalt |

**Alternativ som övervägdes**:

- **TypeScript 7**: snabbare kompilator, men lint med typer fungerar inte med den ännu. Byts
  när typescript-eslint stödjer den.
- **pnpm**: snabbare installation, men npm följer med Node och mallen skriver redan
  `npm install --save-exact` och `npx --no-install`.
- **Biome** i stället för ESLint och Prettier: ett verktyg, men saknar lint som läser typerna.
- **`pyproject.toml` med `uv.lock`** för Python-proven: låser med hashar, men får repot att se
  ut som ett Python-projekt. Ägaren valde bort det.
- **Exempeltester** för att nivåerna inte ska vara tomma: provar inget som specen kräver (YAGNI).
