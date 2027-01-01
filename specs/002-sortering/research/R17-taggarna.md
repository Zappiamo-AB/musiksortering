# R17. Att läsa taggarna och bygga sorteringsplatsen (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Krav FR-001, FR-003e, FR-007, FR-008,
FR-008a, FR-013–FR-015 i [spec.md](../spec.md), och kantfallen om otillåtna tecken och ID3v1
och ID3v2 som säger olika.

**Bakgrund**: R1 valde `music-metadata` för taggarna. Specen lämnar till planen hur filen läses
utan att hela filen laddas ned varje gång, vilken tagg som gäller när filen har flera och hur
reglerna i FR-008, FR-014 och FR-015 tolkas där specen inte säger allt.

**Beslut** (punkt 4 och 5 är ägarens beslut 2026-12-26, övriga punkter
godkända med planen):

1. **Läsningen**: `music-metadata` (13.9.0) läser filen genom `parseFromTokenizer` med en
   tokenizer från `@tokenizer/range` (1.0.1). Adaptern uppfyller `IRangeRequestClient` med
   Drives `files.get` med `alt=media` och en `Range`-rubrik, och storleken kommer från fältet
   `size`. Bara de delar av filen som taggarna ligger i hämtas. Omslagsbilder hoppas över
   (`skipCovers`), och längden räknas inte ut (`duration: false`).
2. **Vilken tagg som gäller**: filformatets egen tagg gäller (ID3v2 i MP3, rå AAC, AIFF och WAV,
   Vorbis-kommentarer i FLAC och Ogg, `ilst` i M4A). ID3v1 och RIFF INFO används bara när
   filen saknar den egna taggen helt. Säger ID3v1 och ID3v2 olika gäller ID3v2, också när ett
   fält i ID3v2 är tomt. Regeln är en ren funktion i domänen som får taggarna per typ.
   **Flera ID3v2-taggar** (FR-007a, ägarens beslut 2026-12-31, #125): en MP3 i prod hade ID3v2.3 med
   genre och sedan ID3v2.4 utan, och tjänsten läste bara den senare. Nu gäller den första i filen,
   och ett saknat eller tomt fält hämtas ur nästa. Fältet tas helt från en tagg: artister ur två
   taggar läggs aldrig ihop. `music-metadata` ger taggarna per version i filens ordning, och
   adaptern skickar dem i den ordningen till den rena funktionen `forstaVardena` i domänen, som tar
   en lista av `Taggar` och ger en. **Känd gräns**: har taggarna samma version slår biblioteket ihop dem,
   och då gäller den senare när de säger olika. Inget fält går förlorat.
   **Två genrefält i M4A** (FR-007b, ägarens beslut 2026-12-31, #127): en M4A i prod fick genren Pop fast
   DJ-programmets genre var en annan. Den troliga orsaken är att `ilst` hade både `gnre` (ett nummer ur
   ID3v1:s lista) och `©gen` (text), och att det första i filen gällde. Det är återskapat med en påhittad
   fil. Nu gäller `©gen` oavsett ordningen, och `gnre` bara när `©gen` inte har något värde. Genrerna tas
   helt från ett av fälten och läggs aldrig ihop.
3. **Bara tre fält lämnar adaptern** (FR-007): genre, artist och titel. Övriga fält som
   biblioteket läser kastas i adaptern och loggas aldrig.
4. **Flera genrer** (FR-015): ett fält med flera värden, eller ett värde med `;`, delas, och
   den första icke-tomma genren gäller. `/` och `,` delar inte (de förekommer i genrenamn).
   Ägarens beslut 2026-12-26.
5. **Artisterna** (FR-014): filnamnet får hela artistfältet, också medverkande artister.
   Har taggen flera artistvärden får filnamnet alla med `, ` emellan (ägarens beslut 2026-12-30).
   Artisten ger ingen mapp, så huvudartisten räknas inte ut (ägarens beslut 2026-12-31). Tomma värden och upprepningar av samma värde tas
   bort. Två värden är samma när de är lika i NFC utan blanksteg i början och slutet. Det första
   behålls, och skillnader i skiftläge räknas som olika värden. Ett kommatecken inne i ett värde delar inte. Flera värden förekommer i Vorbis-kommentarer,
   ID3v2.4 och `ilst`.
6. **Matchningen mot genrelistan** (FR-003e, FR-013): genretaggen jämförs efter att inledande
   och avslutande blanksteg har tagits bort och med Unicode-normalisering NFC och gemener.
   Mappen får genrens namn som i listan.
   **Genremappen i Osorterat** (FR-013a, ägarens beslut 2026-12-30, #117) går före genretaggen.
   Mappnamnen jämförs på samma sätt, nivå för nivå från Osorterat, och ett namn med `/` i en
   Drive-mapp är ett enda namn, inte två nivåer. Passar flera genrer gäller den med flest nivåer
   (ägarens beslut 2026-12-31, när en genre får vara den yttre mappen för andra). Avvalda alternativ: att skriva om genretaggen,
   eftersom det ändrar ljudfilen, och en rättelselista i ett kalkylark, eftersom det är en källa till.
7. **Namnen** (FR-008): reglerna gäller varje mapp- och filnamn för sig. Gränsen 255 byte
   räknas i UTF-8 på hela filnamnet med ändelsen. Blir namnet för långt kortas titeln tecken för
   tecken från slutet tills namnet ryms, utan att ett tecken delas. Blir ett namn tomt efter reglerna (till exempel en titel som
   bara är blanksteg) räknas taggen som saknad, och filen går till `Manuell hantering`. Reglerna
   för tecken, punkt och blanksteg gäller namnet före ändelsen, som i beets: titeln "Natt." ger
   `Natt_.mp3`. Blir titeln tom av kortningen räknas den som saknad, så ett namn utan
   titel uppstår aldrig. Det kontrolleras när platsen byggs, alltså när genren är känd.
   Blanksteg i början och slutet av artisten och titeln tas bort innan namnet sätts ihop. Mapp-
   och filnamnen skrivs med Unicode-normalisering NFC, och nycklarna i indexet jämförs i NFC, så
   att "Björn" i NFC och NFD ger samma plats och en krock.
   **Hela sökvägen** (FR-008b, ägarens beslut 2026-12-30, #116): Rekordbox nekade 2 av de 20 första
   låtarna i prod, med sökvägar på 278 och 269 tecken på en DJ:s Mac. Google Drive tog 108 tecken före
   `Sorterat/`, så 147 var kvar. Platsen under `~/Library/CloudStorage` går inte att ändra
   (support.google.com/drive/answer/12178485), och en symbolisk länk hjälpte inte. I provkörningen av
   680 låtar var 19 längre än 147 tecken och 25 längre än 140. Utan artisten i filnamnet var 2 längre
   än 140. Tecknen räknas i NFC som i JavaScripts `length`. Gränsen 255 byte per namn gäller också:
   titeln kortas tills båda gränserna hålls. När artistmapparna togs bort (ägarens beslut 2026-12-31)
   ändrades regeln: artisten står bara i filnamnet, så den utelämnas aldrig, och ryms ingen titel går
   filen till `Manuell hantering`. Hur många titlar som kortas räknas i nästa provkörning.
8. **Ändelsen** (FR-008a): tas från filnamnet, med gemener. Ljudformaten känns igen på
   ändelsen och kontrolleras mot det `music-metadata` läser ut. Säger de olika går filen till
   `Manuell hantering` med skälet "går inte att tolka".

**Motivering**: läsning av ett byteintervall gör att en körning inte laddar ned tiotals
megabyte per fil, vilket spelar roll för det första beståndet och för kontrollen av filer i
Sorterat (R21). Regeln om formatets egen tagg är densamma som DJ-programmen visar.

**Alternativ som övervägdes**:

- **Ladda ned hela filen som ström** (`parseStream`): inget nytt beroende, men en WAV kan vara
  hundratals megabyte, och ID3v1 i slutet av filen kräver att hela filen läses.
- **Läsa bara de första kilobyten**: ID3v2 med en stor omslagsbild kan vara flera megabyte, och
  M4A kan ha taggarna i slutet.
- **Använda `common` i `music-metadata` direkt**: bibliotekets sammanslagning av taggtyper är
  inte specificerad för fallet att de säger olika. En egen regel i domänen kan testas.
- **Dela på `/`**: "Drum/Bass" och "R&B/Soul" är genrer.
- **Flera ID3v2-taggar** (FR-007a, #125). Den första valdes för att det är den som genreredigeraren (#122)
  visar och ändrar, genom `mutagen`: annars kan ägaren rätta en genre som tjänsten aldrig läser.
  - *Den senare taggen, som förut*: ger "genre saknades" fast genren syns i verktyget.
  - *Bara den första, utan att fylla luckor*: en fil där artisten bara står i den andra går i onödan
    till `Manuell hantering`.
  - *Värdena hopslagna*: två skrivsätt av samma artist skulle stå bredvid varandra i filnamnet.
  - *Inte kontrollerat*: vilken av taggarna Serato och Rekordbox visar.
- **Två genrefält i M4A** (FR-007b, #127). `©gen` valdes för att `gnre` bara rymmer ID3v1:s fasta genrer,
  så en DJ-tagg kan bara stå i `©gen`.
  - *Det första i filen, som förut*: ordningen i filen säger inget om vilken genre DJ:n har valt.
  - *Bara `©gen`*: en fil som bara har `gnre` går i onödan till `Manuell hantering`.
  - *Inte kontrollerat*: vilket av fälten Serato och Rekordbox visar, och fälten i filen som visade felet.

**Nya beroenden** (constitution III): `music-metadata` (MIT, R1) och `@tokenizer/range` (MIT,
samma upphovsperson, beror på `strtok3` som `music-metadata` redan använder).

**Underlag**, kontrollerat 2026-12-26:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Delvis nedladdning | `alt=media` med `Range: bytes=500-999` | developers.google.com/workspace/drive/api/guides/manage-downloads |
| `@tokenizer/range` | 1.0.1. Klienten ska ha `getResponse(method, range)` och `abort()`, `getHeadInfo()` är valfri. Den måste ange filens storlek | github.com/Borewit/tokenizer-range, npm |
| Versioner | `music-metadata` 13.9.0, `strtok3` 10.11.0 | npm 2026-12-26 |

**Kontrollerat med påhittade filer** (T077, T097, 2026-12-29), `music-metadata` 13.9.0 och
`@tokenizer/range` 1.0.1:

- `parseFromTokenizer` tar emot tokenizern från `@tokenizer/range` direkt, när klientens
  `getHeadInfo` ger filens storlek.
- Biblioteket behövde 1,5–33 kB av en fil på 20 MB, utom i Ogg där det blev ungefär 1,2 MB. Det
  mättes utan någon minsta läsning. Adaptern läser minst 512 KiB per anrop, så att de flesta filer
  klaras med få anrop. Ett anrop tar lika lång tid för 512 KiB som för 64 KiB (R15 punkt 3). ID3v1 i
  filens slut läses bara när inga andra taggar har hittats (`skipPostHeaders`), som i punkt 2. En
  MP3 med ett vanligt omslag går då från 5 anrop till 2.
- Biblioteket delar som förval artisten på `/` i ID3v2.3. Adaptern stänger av det med
  `id3v23Separator: ""`.
- Biblioteket kan svälja ett läsfel och svara med det det hann läsa (sett i M4A). Adaptern minns
  därför felet från Drive och kastar det efteråt, så att ett avbrott inte blir "genre saknades".
- Text med ändelsen `.mp3` kan ge ett svar utan `container` i stället för ett fel. Det räknas som
  "går inte att tolka", liksom en tom fil.

- Taggläsaren begär aldrig byte efter filens slut, prövat för alla format med små och stora filer
  och med ID3v1 sist.
- En FLAC som har ID3v2 först, saknar Vorbis-kommentarer och har ID3v1 sist får inga taggar, eftersom
  biblioteket då hoppar över ID3v1. Filen går till `Manuell hantering` med "genre saknades". Det är
  ett undantag från punkt 2 och godtas tills en provkörning visar sådana filer.
- En M4A med ID3v1 sist går inte att tolka, eftersom biblioteket läser de sista byten som en
  trasig atom. Filen går till `Manuell hantering`. Det godtas tills provkörningen visar om sådana
  filer förekommer.

**Val i koden**: `.m4a` och `.aac` godtas för både MP4 och rå AAC, eftersom specen räknar dem som
ett ljudformat. Har en tagg flera titelvärden gäller det första.

**Inte kontrollerat**: ljudfiler från riktiga program. Provkörningen i prod visar hur många som
inte går att tolka.
