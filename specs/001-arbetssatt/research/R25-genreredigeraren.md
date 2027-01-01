# R25. Genreredigeraren i repot (2027-01-01)

Del av [research för 001-arbetssatt](../research.md).

**Bakgrund**: Genreredigeraren är en terminal-app som ändrar genre, titel och artist i lokala
ljudfiler. Den är fristående från sorteringsjobbet. Ägaren vill ha den i repot så att den går att
utveckla vidare (#122). Den läser och skriver taggar med mutagen, som har en GPL-licens.

**Beslut** (ägarens beslut 2027-01-01):

1. **Platsen**: `verktyg/genreredigerare/`. Verktyget ligger utanför `src/`, så lagren,
   täckningsgrinden, arkitekturgrinden och kravmatrisen gäller det inte. Lint, formatering, egna
   prov och CodeScene gäller.
   Den strikta typkontrollen (constitution III) körs bara på TypeScript. Verktygets Python-kod
   typkontrolleras inte, precis som skripten i `scripts/`: repot har ingen typkontroll för Python,
   och mutagen ger värden av olika typ för varje format.
2. **Licensen**: innehållet i `verktyg/genreredigerare/` och proven i `tests/genreredigerare/` har
   licensen GPL-2.0-or-later, med licenstexten i `verktyg/genreredigerare/COPYING`. Resten av repot
   har kvar "all rätt förbehålls" (R1). Sorteringsjobbet använder varken verktyget eller mutagen.
3. **Beroendena** står i `verktyg/genreredigerare/pyproject.toml` med exakta versioner och är låsta
   med alla indirekta beroenden och kontrollsummor i `uv.lock`. Dependabot följer dem med
   ekosystemet `uv`, med samma schema, cooldown, undantag för huvudversioner och
   samlade veckoförslag som `npm`.

   | Paket | Version | Licens | Skäl |
   |-------|---------|--------|------|
   | `mutagen` | 1.48.1 (2026-06-25) | GPL-2.0-or-later | Läser och skriver taggar i alla format utan att röra ljudet |
   | `textual` | 8.2.8 (2026-06-30) | MIT | Gränssnittet i terminalen |

4. **Installationen**: `installera.fish` kopierar verktyget med `pyproject.toml`, `uv.lock` och
   `COPYING` till `~/.local/share/genreredigerare/` och skapar kommandot `genre` i fish. Kommandot
   kör den låsta miljön (`uv run --frozen`) och fungerar från vilken mapp som helst, också med en
   relativ sökväg. Skriptet tar bort filerna som den tidigare versionen lade i `~/bin`
   (`genreredigerare.py` och `genregissning.py`).
5. **Kommandot i repot**: `make genrer MAPP=<mapp>` kör versionen i klonen. Utan `MAPP` stannar
   det med ett fel som säger hur det används.
6. **Proven** ligger i `tests/genreredigerare/` och körs med `make genreprov`, i den låsta miljön
   med samma version av pytest som de andra Python-proven och en total gräns på 120 s. `make check`
   kör målet på samma villkor som `pythonprov`, och CI kör det i jobbet *verktyg*. De ligger
   inte i `tests/unit/`, eftersom proven där körs utan verktygets beroenden. Ljudfilerna är
   påhittade, korta toner som ligger i repot, så proven behöver inte ffmpeg.
7. **Det som proven ska visa**:
   - I MP3 (ID3v2.3 och v2.4, och utan tagg), AIFF, WAV, FLAC, M4A och Ogg ändras bara det valda
     fältet. Ljudet, övriga taggar och Seratos fält är lika före och efter, ID3-versionen behålls,
     och ångra ger tillbaka värdena.
   - När kontrollen av kopian fallerar är originalet orört, byte för byte.
   - Avbryts skrivningen av originalet får filen tillbaka sitt innehåll, byte för byte. Ändrar något
     annat filen under tiden skrivs den inte över.
   - Misslyckas också återställningen finns den orörda kopian kvar i
     `~/.local/state/genreredigerare/raddade/`, bredvid loggen, och felet säger var. Mappen är
     fast, eftersom macOS städar de tillfälliga mapparna. Felet visas före andra fel och försvinner
     inte av sig självt. Låten är märkt som skadad och går inte att ändra förrän appen startas om.
     En ny räddad kopia skriver aldrig över en tidigare, och efter en lyckad ändring finns ingen kvar.
   - Ett val i en ruta hanteras bara av rutan, också med musen.
   - En låt med flera genrer räknas efter det första värdet som inte är tomt, som i tjänsten (FR-015
     i spec 002). En hopslagen text blir aldrig en genre i valet eller förslagen.
   - Appen avslutas inte medan filer skrivs, inte heller med Ctrl+Q.
   - Ett ångra som misslyckas för några filer går att göra om för dem.
   - En flytt till Osorterat skriver aldrig över en fil och görs aldrig från Sorterat.
   - Genrevalet och vänsterlistan visar genrerna i hela Sorterat. En genre som inte finns där är
     markerad.
   - Förslagen visas bara för en låt vars genre inte finns i Sorterat. Inget skrivs förrän
     användaren väljer.

8. **Installationen för DJ:arna** (ägarens beslut 2027-01-02, #149): `installera.sh` kräver varken
   klon, fish eller uv och körs med `sh`, från en fil eller med en rad i Terminal:
   - Det stannar på något annat än macOS, utan att skriva något.
   - Saknas uv i `PATH` och i `~/.local/bin` hämtas det från astral.sh till `~/.local/bin`, i samma
     version som i `ci.yml` (0.14.0), utan att skalets inställningar ändras.
   - Verktyget hämtas från `main` på GitHub och läggs i samma katalog som i punkt 4. En hämtning som
     misslyckas, eller ett arkiv där `genreredigerare.py` eller `uv.lock` saknas, ändrar inte det som
     är installerat. Misslyckas den första hämtningen avslutas skriptet med en annan kod än 0, och
     ingen ikon läggs på skrivbordet. Detsamma gäller när uv eller verktygets paket inte går att hämta.
     Skriptet skriver då "Installationen misslyckades." på standard fel.
   - `Genreredigeraren.command` läggs på skrivbordet. Den hämtar den senaste versionen och öppnar
     `Manuell hantering` i Google Drive för datorn. Går hämtningen inte säger den det och startar den
     installerade versionen. Hittas inte mappen säger den att Google Drive ska startas och avslutas
     med kod 1. En mapp som första argument används i stället.
   - Skriptet gör inget förrän hela filen är läst, så en avbruten hämtning kör aldrig ett halvt skript.

   Ikonen och hämtningsskriptet uppdateras inte av sig själva. Ändras de, eller mappens namn i Drive,
   körs raden i Terminal igen.
   Inte heller uv uppdateras: finns det redan behålls versionen, också när raden körs igen. Kräver
   `uv.lock` en nyare uv än 0.14.0 behöver skriptet först ändras så att det byter ut uv i `~/.local/bin`.

   Repot har inga släppta versioner, så en merge till `main` som ändrar verktyget når DJ:arna vid
   nästa start. Programmet läggs inte i den delade enheten: där kan alla DJ:er ändra det, och kopian
   skulle bytas för hand vid varje version.

**Motivering**:

- **Licensen**: GPL 2.0 avsnitt 2 b kräver att ett verk som helt eller delvis innehåller eller
  bygger på programmet sprids under samma licens. FSF anser att ett program som använder ett
  GPL-bibliotek omfattas ("the work as a whole must be licensed under the GPL"), också när
  språket är tolkat. Avsnitt 2 undantar program som bara ligger bredvid varandra på samma
  lagringsmedium ("mere aggregation"), och därför berörs inte resten av repot.
- **Invändningar**: det är FSF:s tolkning och inte prövat här. FSF skriver själv att gränsen
  mellan ett och två program avgörs av domstol. Repot sprider inte mutagens kod, så det går att
  hävda att kravet inte gäller. Beslutet är det försiktiga valet. Följden är att andra får
  använda, ändra och sprida verktyget.
- **Låsningen**: versionerna inne i skriptet (PEP 723) låser inte de indirekta beroendena, och vi
  har inte hittat något stöd för dem i Dependabot. `uv.lock` stöds enligt uv:s dokumentation.

Källor, lästa 2027-01-01:

| Vad | Källa |
|-----|-------|
| Licensen för mutagen och textual | Paketens metadata (`License-Expression`) och mutagens `COPYING` |
| Program som använder ett GPL-bibliotek | gnu.org/licenses/gpl-faq.html, `#IfLibraryIsGPL`, `#IfInterpreterIsGPL`, `#GPLStaticVsDynamic` |
| Var gränsen går mellan två program | gnu.org/licenses/gpl-faq.html, `#MereAggregation` |
| Dependabot och `uv.lock` | docs.astral.sh/uv/guides/integration/dependabot/ |
| Cooldown för `uv` | docs.github.com, *Dependabot options reference* |

**Provat i programmen** (ägaren, 2027-01-01, T215): genren ändrad i en MP3 med cue points, och alla
var kvar i Serato.

**Inte kontrollerat**: detsamma i Rekordbox, och i Serato med andra format än MP3. Där visar bara
proven att fälten är oförändrade. Ägaren beslutade 2027-01-01 att provet i Serato räcker.

**Alternativ som övervägdes**:

- **Ett annat bibliotek**: skrivningen av taggar, med risken för cue points, skulle behöva provas om.
- **Ett privat repo**: ett repo till att förvalta, och proven skulle skiljas från det här repots CI.
- **Behålla "all rätt förbehålls"**: strider mot FSF:s tolkning.
