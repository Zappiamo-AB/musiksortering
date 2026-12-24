# R8. Grindarna är oberoende av språk

Del av [research för 001-arbetssatt](../research.md).

**Beslut**:

1. Arkitekturgrinden, täckningsgrinden och kravmatrisens grind följer med mallen, med en kärna i
   Python som bara använder standardbiblioteket. Kärnan jämför med en baslinje som bara får bli
   bättre, och ändrar aldrig baslinjen själv (`docs/grindar.md`).
2. Det som beror på domänkodens språk lämnas av adaptrar, kommandon som skriver JSON på stdout:
   beroendena mellan kontexterna och testerna med märkningar. Täckningen läses som LCOV, som de
   flesta språk kan skriva. Kommandona står i `config/grindar.json`.
3. Python-adaptrarna följer med, eftersom det första projektet från mallen är skrivet i Python.
   För Go och Rust beskriver `docs/grindar.md` vad adaptern ska lämna.
   *Musiksortering*: domänkoden är TypeScript (R1), så Python-adaptrarna används inte för den.
   De följer ändå med ordagrant, eftersom kärnans prov använder dem och nästa synk med mallen
   då blir en ren diff (ägarens beslut 2026-12-22, #23). Adaptrarna för TypeScript, med
   beroendena från dependency-cruiser och testerna med märkningar från Vitest, och
   `config/grindar.json` kommer i #10 och #11.
4. Dubbletterna hittas med jscpd och filerna som ändras ihop med gitloggen, som redan fungerar
   för alla språk. Testfilerna i historiken är de som matchar `.claude/omraden.json`.
5. Grindarna, inställningen, baslinjerna och `scripts/adaptrar/` hör till kärnans skydd för
   autonoma sessioner (R6).
6. Varje PR får en kommentar med måtten och trenden över de senaste mergarna, och historiken
   sparas i `docs/matt/historik.json` efter varje merge. Måtten räknas utan skrivrätt i jobbet
   som kör PR:ens kod, och kommentaren skrivs i ett eget jobb med skripten från `main` (R7
   punkt 5). Täckningen av TypeScript under e2e i DJ Piggvar ersätts av täckningen med alla
   nivåer.
7. Spårningen av anrop i ett scenarios tester (`make spar`) och täckningen per scenario tas inte
   med, eftersom de kräver språkets egen instrumentering. De står som kända begränsningar.
8. *Musiksortering*, arkitekturkontrollen och arkitekturgrinden (ägarens beslut 2026-12-23,
   #10):
   - Koden ligger i `src/<kontext>/{doman,tillampning,adaptrar}/`. Kontextens publicerade
     modul är `src/<kontext>/index.ts`, kompositionsroten är `src/ingangar/` och det som delas
     ligger i `src/gemensamt/`. Reglerna i `.dependency-cruiser.cjs` är generiska för den
     strukturen och körs med `make arkitektur`. Kontextkartan (`docs/doman/kontextkarta.md`)
     kommer med den första featurespecen.
   - Den första baslinjen är tom, eftersom `src/` inte finns än. PR:en som lägger till den
     första kontexten skriver om baslinjen och motiverar det.
   - Adaptern `scripts/adaptrar/typescript_beroenden.py` är skriven i Python med bara
     standardbiblioteket, som kärnan. Den kör dependency-cruiser med `npx --no-install` och
     översätter svaret till formatet i `docs/grindar.md`.
   - `adaptrar` importerar bara kontextens egna `doman`, `tillampning` och `adaptrar` och
     `src/gemensamt/index.ts`, inte andra kontexter, inte ens deras publicerade modul (ägarens
     beslut 2026-12-23, #29).
   - `doman` och `src/gemensamt/` importerar inga moduler utanför `src/`: inga av Nodes
     inbyggda moduler (med eller utan `node:`) och inga npm-paket, utan undantag. Domänen är
     ren kod utan I/O (constitution IV), och det den behöver utifrån når den via en port i
     `tillampning`. `src/gemensamt/` omfattas eftersom `doman` får importera
     `src/gemensamt/index.ts` och annars kunde nå I/O den vägen (ägarens beslut 2026-12-24,
     #30).
   - Kompositionsroten `src/ingangar/` har inga lager. Lagerreglerna gäller inte där, inte heller
     för en mapp i den som heter `doman`, `tillampning` eller `adaptrar` (ägarens beslut
     2026-12-24, #37).
   - Typimporter (`import type`) räknas inte som beroenden, varken i lagerreglerna eller i
     cyklerna, på samma sätt som Python-adaptern inte räknar importer under `TYPE_CHECKING`.
   - Dubbletterna letas bara i `src` (`.ts`) med grindens förvalda `min_tokens`.
   - `config/grindar.json` får bara avsnittet `arkitektur` nu. Måtten i PR:erna och historiken
     kommer igång med det, och täckningen och kravmatrisen saknas i dem tills #11.
   - `.dependency-cruiser.cjs` skyddas mot autonoma sessioner i `agent/projekt.json`
     (`skyddat.filer`), eftersom den är kontraktet som kontrollen tillämpar.

**Motivering**: Grindarna i DJ Piggvar (research R42 och R43 där) var skrivna för Python, med
grimp, coverage.py och pytests insamling. Mallen ska fungera för Go och Rust också, och ägaren
valde 2026-12-22 en gemensam kärna med adaptrar framför en kopia per språk. Jämförelsen med
baslinjen, cyklerna, dubbletterna och historiken är samma i alla språk, så den skrivs en gång.
Det som skiljer, hur beroenden och märkningar läses, är litet och går att skriva i projektets
eget språk. Ägaren valde också att alla tre grindarna kommer i en PR, och bad sedan att måtten i varje PR
skulle följa med.

**Alternativ som övervägdes**:

- Kopiera Python-versionen med sökvägarna i en inställningsfil. Snabbast, men grindarna hade
  bara fungerat för Python.
- Bara beskriva grindarna i constitution och checklistan och låta varje projekt skriva egna.
  Det hade gett olika grindar i varje projekt och mer arbete i varje.
- grimp för Python-adapterns beroenden. Adaptern läser i stället importerna med `ast`, så att
  den inte kräver något beroende och kan köras med datorns `python3`.
