# Datamodell: Sortering av musikfiler i Drive

Begreppen följer [ordlistan](../../docs/doman/ordlista.md). Namnen i koden är ordlistans ord utan
å, ä och ö. Inget sparas mellan körningarna utom i Drive (märkningen) och i revisionsloggen
(R15, R16).

## Värdeobjekt (domänen, kontexten `sortering`)

| Värdeobjekt | Fält | Regler |
|-------------|------|--------|
| `Taggar` | `genrer: string[]`, `artister: string[]`, `titel: string \| null`, `signerad: boolean` (R26) | Läses ur formatets egen tagg (den första när ID3v2 finns flera gånger, med luckorna fyllda ur nästa, FR-007a, och i M4A `©gen` före `gnre`, FR-007b), ID3v1 och RIFF INFO bara när den saknas (R17 punkt 2). Ett fält som är tomt efter att blanksteg har tagits bort räknas som saknat. Genrerna delas på flera värden och `;` (R17 punkt 4). Artisterna är taggens värden i ordning (R17 punkt 5) |
| `Genre` | `namn: string` | Ett namn ur genrelistan, skrivet som i listan, eller en genre som tjänsten har skapat, skriven som mappen (FR-016a). Ett `/` i namnet är en undermapp (FR-003e). Skapas bara genom matchning mot listan och de skapade genrerna, ur en signerad genretagg (FR-016a), av genremappen i Osorterat (FR-013a) eller av genretaggen efter mappningsreglerna (FR-003e, FR-013) |
| `Filnamn` | `namn: string`, `andelse: string` | Byggt enligt FR-008, högst 255 byte i UTF-8, med titeln kortad så att sökvägen blir högst 140 tecken (FR-008b), ändelsen med gemener (FR-008a) |
| `Sorteringsplats` | `genre: Genre`, `filnamn: Filnamn` | `<genre>/<artist> - <titel>.<ändelse>` (FR-001, FR-014), där `<artist>` är alla artistvärden med `, ` emellan. Har en nyckel för indexet: texten `<genre>/<filnamn>`. Hashvärdet för märkningen räknas ut i adaptern för Drive, inte i domänen, eftersom `doman` inte får importera `node:crypto` (R16 punkt 4) |
| `Skal` | `typ`, `text` | Skälet för `Manuell hantering` eller `Dubbletter`. Typerna och texterna står i [contracts/revisionslogg.md](./contracts/revisionslogg.md) |

## Entiteter

| Entitet | Fält | Kommentar |
|---------|------|-----------|
| `Musikfil` | `id`, `namn`, `mimeTyp`, `foralder`, `md5`, `storlek`, `skapad`, `andrad`, `markning` | Bara fälten i R16 punkt 7. `markning` är `appProperties` (R16 punkt 4, R18 punkt 1). Identiteten är Drives id |
| `Korning` | `id` (Cloud Runs körning), `start`, `prov: boolean`, `tidsbudget` | Har indexet och sammanställningen. En körning per jobbkörning. Ingen egen typ i koden, eftersom inget sparas mellan körningarna: `id` och `prov` ligger i loggmiljön (`src/ingangar/jobb.ts`), `start` i behandlingen och `tidsbudget` i inställningarna |
| `Index` | Platser i Sorterat → fil-id, MD5 i Sorterat → fil-id och plats (av flera filer med samma MD5 den som skapades först i Drive, och sedan den med lägst id), upptagna namn i `Manuell hantering` och `Dubbletter` | Byggs ur genomgången och uppdateras efter varje genomfört beslut (R15 punkt 5) |
| `Sammanstallning` | Antal per utfall, skäl per fil, felplacerade, utan taggar och okänd genre i Sorterat, förslag på genrer | Format i [contracts/revisionslogg.md](./contracts/revisionslogg.md) |

## Beslut

Domänens funktion `besluta(fil, taggar, index, konfiguration, nu)` ger ett beslut. Ordningen
nedan är också ordningen kontrollerna görs i.

| Beslut | När | Krav |
|--------|-----|------|
| `Vanta` | Den senaste av `skapad` och `andrad` är mindre än `vantetidMinuter` sedan (en tid längre fram än så räknas inte, R15 punkt 8), tiderna är de som Drive anger och kan komma från datorn (R16), och filen har inte laddats upp av samma körning (en post ur en zip-fil). Märkningen `urZip` påverkar inte väntetiden | FR-002a, US1 s7, R18 punkt 3 |
| `ManuellHantering("inte ett ljudformat")` | Filen saknar MD5 i Drive (ett Google-dokument), oavsett namn. Kontrolleras före zip och ljudformat | FR-003c, R16 punkt 2 |
| `ManuellHantering("zip i zip")` | Filen är en zip med märkningen `urZip`, alltså uppackad ur en annan zip | FR-003b, R18 punkt 4 |
| `PackaUpp` | Filen är en zip utan märkningen `urZip` | FR-003b, R18 |
| `ManuellHantering("inte ett ljudformat")` | Varken ljudformat eller zip | FR-003c, US1 s10 |
| `Dubblett(av)` | Samma MD5 som en fil i Sorterat, också när taggarna saknas eller inte går att tolka. Väntar aldrig på nya genrer (R26 punkt 7) | FR-003a, US1 s8 |
| `ManuellHantering("går inte att tolka")` | Taggarna gick inte att läsa, eller formatet stämmer inte med ändelsen | FR-003, R17 punkt 8 |
| `ManuellHantering("<fält> saknades")` | Genre, artist eller titel saknas. I en genremapp räknas genren aldrig som saknad | FR-003, FR-013a, US1 s4 |
| `ManuellHantering("okänd genre: <genre>")` | Genren finns varken i listan efter reglerna eller bland de skapade, signaturen skapar den inte (FR-016a), och filen ligger inte i en genremapp. Avgörs sist i körningen (R26 punkt 7) | FR-003, FR-003e, US1 s3 |
| `ManuellHantering("krock med <plats>")` | Platsen är upptagen i indexet | FR-003, US1 s6, R15 punkt 5 |
| `Flytta(plats, nyGenre)` | Annars. `nyGenre` är genrens namn när låten skapar genren, annars utelämnat | FR-001, FR-016a, US1 s1 |

Tills fas 4 byggs ger en zip-fil med MD5 alltid `Vanta`, oavsett tiderna: den ligger kvar i
Osorterat och räknas i `vantar` (ägarens beslut 2026-12-29).

Med US3 kommer `SlaUpp` före "saknades": filen slås upp i den externa källan innan den
sorteras. Med US4 ger filerna i Sorterat ett eget beslut till sammanställningen (R21).

## Tillstånd för en fil

```text
Osorterat ──Flytta──────────► Sorterat/<genre>/            (märkt med platsen)
    │  └─ManuellHantering───► Manuell hantering/           (löpnummer vid samma namn)
    │  └─Dubblett───────────► Dubbletter/                  (löpnummer vid samma namn)
    │  └─PackaUpp───────────► posterna till zip-filens mapp, zip-filen till Manuell hantering
    └─Vanta─────────────────► kvar i Osorterat till nästa körning
```

Tjänsten flyttar aldrig något ur Sorterat, `Manuell hantering` eller `Dubbletter` (FR-003d,
Assumptions). Varje övergång har en revisionsrad före (`paborjad`) och efter (`klar`).

## Konfiguration

Genrelistan, mappningsreglerna och inställningarna: se
[contracts/konfiguration.md](./contracts/konfiguration.md).
