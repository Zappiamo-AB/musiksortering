# R26. Nya genrer ur signerade genretaggar (2027-01-01)

Del av [research för 002-sortering](../research.md). Krav FR-016a, FR-016b och FR-016c i
[spec.md](../spec.md), #134 och #145.

**Status**: godkänd av ägaren 2027-01-01, med jämförelsen i punkt 4.

**Bakgrund**: en ny genre ska gå att skapa utan en PR. Genreredigeraren (R25 i 001-arbetssatt) signerar
genretaggen, och tjänsten skapar mappen. Specen lämnar till planen hur signaturen ser ut, hur mappen märks
och hur de signerade låtarna kommer först.

**Beslut**:

1. **Signaturen**: `v1:` och SHA-256 i hex av texten `musiksortering-genre:` följd av genretaggen, i NFC
   utan yttre blanksteg, kodad i UTF-8. Skiftläget ingår, så varje ändring av taggen gör signaturen
   ogiltig. `v1` gör att formatet går att byta. Den gäller taggens första genre (FR-015).
2. **Fältet** heter `MUSIKSORTERING_GENRE`: en `TXXX`-ram i ID3v2, ett Vorbis-fält i FLAC och Ogg och
   `----:se.zappiamo:MUSIKSORTERING_GENRE` i M4A. Kommentarsfältet används inte, eftersom det syns för
   DJ:arna och kan ha annat innehåll.
3. **Kontrollen av signaturen** görs i adaptern för taggarna, som har `node:crypto`. Domänen får bara
   `signerad: boolean` i `Taggar`. Signaturen loggas inte.
4. **Genren ur taggen** är en ren funktion i domänen: taggen ska vara siffror, blanksteg och text. Den
   används både för att skapa en genre och för att känna igen en skapad. Genrer med en regel, som
   `2 RADIO R&B`, skrivs som i genrelistan. Utan regel blir `1 HOUSE R&B` `House/R&b`, och då behövs en
   regel i repot eller ett nytt namn på mappen. Flera blanksteg i rad räknas som ett, också i `5  OTHER`.
   Signaturen räknas ut på taggen som den står (punkt 1), och genrelistan och reglerna jämförs som förut
   (FR-013).
   Innan en signerad låt skapar en genre jämförs namnet med genrelistan och de skapade genrerna, utan
   skillnad mellan skiftlägen eller mellan bindestreck och mellanslag. `3 RADIO HIP HOP` hamnar därför i
   `Radio/Hip-hop`. Genrelistan går före de skapade. Då skapas ingen genre, och `nyGenre` utelämnas. En
   osignerad låt jämförs inte så. Verktyget känner inte till genrelistan och visar `Radio/Hip hop`.
5. **Märkningen**: mappen får `appProperties` `genre=skapad`. En ny mapp skapas med märkningen i samma
   anrop, före flytten av låten. Finns mappen omärkt får den märkningen med `files.update`. En yttre mapp
   som bara skapas för undermappens skull märks inte. Avbryts körningen efter mappen finns en tom genre,
   och nästa körning fortsätter. Ändras den signerade låten precis före flytten ligger
   den kvar, men genren finns. Den har då ingen revisionsrad med `nyGenre`.
6. **De skapade genrerna** läses ur samma listning som i dag: märkta mappar direkt i Sorterat eller en nivå
   ned, utan `/` i namnet. En märkt mapp på en annan plats är ingen genre. Genrelistan i repot gäller vid
   samma namn. Finns genren i två mappar, också med olika skiftläge, gäller den som skapades först, som för
   andra mappar. Inget slås ihop.
7. **Signerade låtar först**: en låt med en okänd genre läggs åt sidan tills alla andra filer i körningen är
   avgjorda och avgörs sedan på nytt. Då finns alla genrer som körningen skapar. Ingen fil läses två gånger.
   - En låt i Osorterat läggs också åt sidan när den ligger i en mapp som inte i sin helhet är en känd
     genre, till exempel `Osorterat/House/Orkester/` när bara House finns (ägarens beslut 2027-01-01).
     En dubblett väntar aldrig, eftersom en ny genre inte ändrar beslutet (ägarens beslut 2027-01-01, #72).
     Blir en väntande låt en dubblett först när en begränsad körning har nått sitt antal ligger den kvar
     till nästa körning.
     Av två likadana låtar får den yngre platsen när den äldre väntar och de skulle få olika platser, till
     exempel när den äldre ligger i `Osorterat/Skivor/` och den yngre i genremappen `Osorterat/Pop/`. Den
     äldre blir då dubbletten (ägarens beslut 2027-01-01, #72).
   - När låtar väntar läses inga nya filer efter halva tidsbudgeten. Resten av tiden går till de väntande,
     de signerade först. Annars kunde ett stort bestånd i vanliga undermappar läsas om i varje körning utan
     att något flyttades (SC-004). En osignerad låt kan då gå till `Manuell hantering` innan den signerade
     är läst (ägarens beslut 2027-01-01). Läsningar som pågår då används inte, som när budgeten tar slut.
   - En låt som vill ha samma plats som en väntande låt före den i ordningen väntar också, så att den första
     får platsen (R15 punkt 5). Undantaget är den signerade låten som skapar genren: den avgörs före
     osignerade med samma plats, eftersom genren inte finns utan den. I en begränsad körning som har nått
     sitt antal ligger låten som väntar på platsen kvar.
   - En signerad låt som krockar skapar ingen genre, och mappen märks inte.
   - Tar tidsbudgeten slut ligger de kvar i Osorterat och räknas i `kvar`.
   - I en begränsad körning som har nått sitt antal går de som fortfarande är okända till
     `Manuell hantering`, och de andra ligger kvar (FR-022a).
   - En signerad låt som ännu väntar (FR-002a) skapar ingen genre, så en osignerad låt kan då hinna gå till
     `Manuell hantering`.
8. **Loggen**: revisionsraden för låten som skapar genren får fältet `nyGenre` med genrens namn, också i en
   provkörning. En provkörning räknar genren som skapad för resten av låtarna, utan att ändra Drive.
9. **Verktyget**: en genre räknas som ny när ingen låt i Sorterat har taggen. Signaturen kan då skrivas i
   onödan, när genren har en regel men inga låtar, och det gör inget eftersom reglerna gäller först. Genretaggen
   och signaturen skrivs i samma kontrollerade kopia, så att filen aldrig har bara den ena ändringen.
   Ägarens beslut 2027-01-01 om bekräftelsen:
   - Rutan visar mappen som taggen ger enligt punkt 4, att en genre som redan finns med ett annat skrivsätt
     används i stället, och tipset om bindestreck. Enter bekräftar. Esc går tillbaka till genrevalet med
     texten kvar.
   - Rutan visas också när låten redan har taggen men ingen låt i Sorterat har den, så att en väntande låt
     kan signeras utan att taggen ändras.
   - Är Sorterat inte läst, eller hittas det inte, räknas alla taggar som nya, och rutan säger att genren kan
     redan finnas.
   - En ny tagg som inte är siffror, blanksteg och text (punkt 4) går inte att skriva. Rutan säger hur en ny
     genre skrivs, och bara Esc finns.
   - `5 OTHER` skapar aldrig en genre (FR-016a). Rutan säger det, och Enter skriver taggen utan signatur.
     Taggen känns igen som i tjänsten, utan skillnad mellan skiftlägen och med flera blanksteg som ett.
   - Känd begränsning, som ägaren har accepterat: verktyget ser bara taggarna i Sorterat, inte om låten ligger
     i mappen som taggen ger. Har en låt i Sorterat taggen men ligger i en annan genre, till exempel efter en
     genremapp i Osorterat (FR-013a), räknas taggen som känd och signeras inte. Nästa låt med taggen hamnar då
     i `Manuell hantering`. Byts taggen på den första låten räknas genren som ny igen.
   Ägarens beslut 2027-01-01 om en ny genre som inte är skapad (FR-016c, #145):
   - `o` visar en ruta när någon av låtarna har en ny tagg utan giltig signatur. Rutan visar taggarna och
     mapparna de ger, eller antalet när de är många. Enter skapar genrerna och flyttar, `f` flyttar ändå och
     Esc avbryter. Att flytta ändå behövs, eftersom en genre kan ha en regel men inga låtar i Sorterat.
   - Kan någon av taggarna inte bli en genre, som `Deep House` och `5 OTHER`, finns bara `f` och Esc, och
     rutan råder till att byta genre med `g`. Visar rutan bara antalet nämner den ändå taggarna som inte kan
     bli en genre, till exempel `Kan inte bli en genre: Deep House`: högst tre, och sedan antalet resten.
   - Signaturen skrivs före flytten. En låt som inte går att signera flyttas inte. Ett enda ångra tar
     tillbaka både flytten och signaturen.
   - Är Sorterat inte läst räknas alla taggar som nya, som i bekräftelsen, och rutan säger det.
   - Raden i genrevalet är `+ Skapa genren: <tagg>` i grönt när taggen kan bli en genre, annars taggen i gult
     med texten att den inte kan bli en genre. Båda visar hur många låtar i mappen som har taggen. Det gäller
     också när Sorterat inte är läst, så en genre som redan finns kan då visas som en att skapa. Bekräftelsen
     säger att den kan finnas.
10. **Två implementationer, samma facit**: verktyget (Python, GPL) och tjänsten (TypeScript) delar ingen kod.
    Båda provas mot samma påhittade exempel i en JSON-fil under `tests/`.

**Motivering**: märkningen i Drive gör att tjänsten inte behöver något eget lager och att omdöpta mappar
fungerar. Att lägga okända åt sidan ger samma resultat som att läsa alla låtar två gånger, utan att taggarna
i hela Osorterat måste läsas innan något flyttas.

**Alternativ som övervägdes**:

- **Hemlig nyckel**: kräver en hemlighet på varje dator. Valdes bort av ägaren.
- **Alla mappar i Sorterat är genrer**: House, Radio och Set skulle bli genrer. Valdes bort av ägaren.
- **Läsa alla taggar först**: körningen skulle kunna använda hela tidsbudgeten innan något flyttas.
- **Skapade genrer i en fil i Drive**: en källa till som kan säga emot mapparna.

**Kontrollerat** 2027-01-01, lokalt med de påhittade ljudfilerna i repot:

| Vad | Utfall |
|-----|--------|
| Fältet skrivet med mutagen 1.48.1 och läst med `music-metadata` 13.9.0 | Lika i MP3 (ID3v2.3 och 2.4), AIFF, WAV, FLAC, M4A och Ogg |
| Kontrollsumman av samma tagg i Python och Node, med `Å` | Lika |

**Kontrollerat i testmiljön 2027-01-01** (T217), som jobbets konto med påhittade mappar. Googles sidor om
egenskaper nämner bara filer, inte mappar
(developers.google.com/workspace/drive/api/guides/properties, läst 2027-01-01):

| Vad | Utfall |
|-----|--------|
| `files.create` av en mapp med `appProperties` `genre=skapad` | 200, och mappen är märkt |
| `files.update` av `appProperties` på en omärkt mapp | 200, och mappen är märkt |
| `files.update` av namnet på en märkt mapp | 200, och märkningen finns kvar |
| Mapparna i tjänstens listning | Syntes efter 59 sekunder, med det nya namnet och märkningen |

En körning som startar inom ungefär en minut efter att en genre skapades kan alltså sakna den. Schemat går
var tionde minut, så det gäller en körning som startar direkt efter en annan.

**Kontrollerat i Serato 2027-01-01** (T228, ägaren), med en signerad kopia av en FLAC-låt: signaturen gällde
före och efter att Serato hade sparat en ny cue point, antalet Serato-fält var detsamma (8), och alla cue
points fanns kvar.

**Inte kontrollerat**:

- **Rekordbox**, och andra format än FLAC i Serato (ägarens beslut 2027-01-01). Tappas fältet efter att låten
  har sorterats gör det inget, eftersom genren finns. Tappas det före sorteringen hamnar låten i
  `Manuell hantering` och kan signeras igen.
