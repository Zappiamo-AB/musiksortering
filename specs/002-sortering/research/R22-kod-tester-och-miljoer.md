# R22. Kontexter, tester, miljöer och driftsättning (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Constitution II, IV och VI, och R1.

**Beslut** (godkänt med planen):

1. **DDD-djup** (constitution IV): taktisk DDD i liten skala. En kontext, `sortering`, i spec
   002 för US1, US2 och US4. US3 får kontexten `taggning` (uppslag i den externa källan och
   skrivning av taggar), som `sortering` når genom dess publicerade modul. Kontexterna står i
   [docs/doman/kontextkarta.md](../../../docs/doman/kontextkarta.md) och begreppen i
   [docs/doman/ordlista.md](../../../docs/doman/ordlista.md).
2. **Domänen är rena funktioner**: ur en fils uppgifter, dess taggar, indexet över Sorterat och
   konfigurationen räknar domänen fram ett *beslut* (flytta, manuell hantering, dubblett, vänta,
   packa upp). Tillämpningen genomför besluten genom portarna. Värdeobjekten (`Taggar`,
   `Genre`, `Sorteringsplats`, `Filnamn`) validerar sig själva och är oföränderliga.
3. **Körs utan byggsteg**: Node 24 kör TypeScript direkt (typerna tas bort när filen laddas).
   `tsconfig.json` får `erasableSyntaxOnly` och `allowImportingTsExtensions`, så att syntax som
   inte går att ta bort (till exempel `enum`) fälls av typkontrollen. Provat 2026-12-26 med
   Node 24.24.0: en `.ts`-fil med typer körs utan varning, och `enum` avvisas.
4. **Containern**: `node:24-slim` låst med digest, `npm ci --omit=dev`, `src/` och
   `config/sortering/`, och kommandot `node src/ingangar/jobb.ts`. Byggs i CI och läggs i
   Artifact Registry i `europe-north2`. Bygget, taggen och gallringen står i R24.
   **CI-steget utan Drive** (T094, ägarens beslut 2026-12-30) kör containern två gånger:
   konfigurationens kontroll (`src/ingangar/konfigurationskontroll.ts`) ska ge slutkod 0, och jobbet med
   `SORTERING=pa` men utan `DELAD_ENHET` ska ge slutkod 1 och felposten om `DELAD_ENHET`. Båda
   kontrolleras, eftersom en krasch vid starten också ger slutkod 1.
5. **Testnivåerna**, i `tests/` som `*.test.ts` (R9 punkt 4):

   | Nivå | Katalog | Vad | Körs med |
   |------|---------|-----|----------|
   | Enhet | `tests/unit/` | Domänen och tillämpningen med falska portar, 100 % grentäckning i `doman` | `make test` |
   | Integration | `tests/integration/` | Adaptrarna: läsning av taggar i påhittade filer, zip, konfigurationen, Drive med en falsk klient | `make test` |
   | Acceptans | `tests/e2e/` | Varje scenario genom ingången med en Drive i minnet och påhittade ljudfiler | `make e2e` |
   | Rök | `tests/rok/` | Det driftsatta jobbet i testmiljön: en påhittad fil i Osorterat, en körning, platsen och revisionsraden | CI efter driftsättning |

   Ett acceptanstest märks med `// scenario: 002 us1_s1` raden ovanför och heter
   `"us1_s1: …"` (adaptern i R9 punkt 7). De påhittade ljudfilerna byggs av en hjälpfunktion
   i testerna (tystnad med taggar), så inga riktiga filer finns i repot. Scenariot om en
   avbruten körning (US1 scenario 5) använder en Drive i minnet som kastar ett fel vid ett
   valt anrop.
6. **Bevis**: acceptanstesterna skriver körningens sammanställning och revisionsrader som
   JSON-artefakt i CI, och röktestet gör detsamma i testmiljön (constitution II).
7. **Miljöerna** (constitution VI):

   | Miljö | Drive | Körs | Schema |
   |-------|-------|------|--------|
   | local | Ingen. En Drive i minnet | `make test`, `make e2e` | Inget |
   | test | Testprojektet och en egen delad enhet med påhittade ljudfiler | CI efter merge, röktestet och provkörningar | Inget (R15 punkt 1) |
   | prod | Den riktiga delade enheten | Cloud Scheduler | Var 10:e minut, utom 03:00–07:00 (R15) |

8. **Förutsättningar**: drift utan nyckelfiler (#15), CI-driftsättning med OIDC (#16) och
   testmiljön med röktest (#17) i uppstartslappen är klara och provade med en tom ändring
   innan första skivan av US1 mergas (constitution VI). Tjänstekontot är medlem i båda
   delade enheterna med rollen *Innehållshanterare*, som får flytta filer men inte radera dem
   för gott.

**Ägarens beslut 2026-12-28 till punkt 8**: del A av skiva 0 (#83), som inte ändrar `infra/`,
mergas utan att vänta på #17. Del B, som driftsätter jobbet, väntar på #17.

**Kontrollerat i #15** (2026-12-28, R14 punkt 7 i 001-arbetssatt): rollen *Innehållshanterare*
räcker för att skapa mappar, ladda upp och flytta, och den får lägga i papperskorgen men inte
radera för gott. Den delade enheten för prod heter *Musiksortering* och den för test
*Musiksortering testmiljö*.
