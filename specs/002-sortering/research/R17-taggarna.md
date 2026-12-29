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
3. **Bara tre fält lämnar adaptern** (FR-007): genre, artist och titel. Övriga fält som
   biblioteket läser kastas i adaptern och loggas aldrig.
4. **Flera genrer** (FR-015): ett fält med flera värden, eller ett värde med `;`, delas, och
   den första icke-tomma genren gäller. `/` och `,` delar inte (de förekommer i genrenamn).
   Ägarens beslut 2026-12-26.
5. **Medverkande artister** (FR-014): huvudartisten är texten före den första förekomsten av
   ` feat. ` eller ` ft. `, oavsett skiftläge, med blanksteg borttagna. Inom parentes
   (`Ture Turbot (feat. Stig Spigg)`) räknas också. `featuring` och `&` delar inte.
6. **Matchningen mot genrelistan** (FR-003e, FR-013): genretaggen jämförs efter att inledande
   och avslutande blanksteg har tagits bort och med Unicode-normalisering NFC och gemener.
   Mappen får genrens namn som i listan.
7. **Namnen** (FR-008): reglerna gäller varje mapp- och filnamn för sig. Gränsen 255 byte
   räknas i UTF-8 på hela filnamnet med ändelsen. Blir namnet för långt kortas titeln tecken för
   tecken från slutet tills namnet ryms, utan att ett tecken delas. En artistmapp längre än
   255 byte kortas på samma sätt. Blir ett namn tomt efter reglerna (till exempel en titel som
   bara är blanksteg) räknas taggen som saknad, och filen går till `Manuell hantering`. Reglerna
   för tecken, punkt och blanksteg gäller namnet före ändelsen, som i beets: titeln "Natt." ger
   `Natt_.mp3`. Blir titeln tom av kortningen räknas den som saknad, så ett namn utan
   titel uppstår aldrig. Det kontrolleras när platsen byggs, alltså när genren är känd.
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

**Nya beroenden** (constitution III): `music-metadata` (MIT, R1) och `@tokenizer/range` (MIT,
samma upphovsperson, beror på `strtok3` som `music-metadata` redan använder).

**Underlag**, kontrollerat 2026-12-26:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Delvis nedladdning | `alt=media` med `Range: bytes=500-999` | developers.google.com/workspace/drive/api/guides/manage-downloads |
| `@tokenizer/range` | 1.0.1. Klienten ska ha `getResponse(method, range)` och `abort()`, `getHeadInfo()` är valfri. Den måste ange filens storlek | github.com/Borewit/tokenizer-range, npm |
| Versioner | `music-metadata` 13.9.0, `strtok3` 10.11.0 | npm 2026-12-26 |

**Inte kontrollerat**: exakt hur `parseFromTokenizer` tar emot tokenizern från
`@tokenizer/range` i version 13.9.0. Det prövas i första skivan med påhittade filer.
