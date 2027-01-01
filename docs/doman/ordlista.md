# Ordlista

Samma ord i spec, kod, tester och loggar (constitution IV). Namnen i koden skrivs utan å, ä och
ö (`Sorteringsplats`, `Korning`, `ManuellHantering`).

| Begrepp | Kod | Betydelse |
|---------|-----|-----------|
| Delad enhet | `DeladEnhet` | Zappiamos delade enhet i Google Drive där mapparna ligger |
| Osorterat | `osorterat` | Mappen där DJ:arna lägger filer. Undermappar räknas som Osorterat |
| Sorterat | `sorterat` | Mappen med genremapparna och låtarna som DJ:arna synkar |
| Manuell hantering | `manuell` | Mappen för filer som tjänsten inte kan sortera. Ägaren hanterar den |
| Dubbletter | `dubbletter` | Mappen för filer med samma innehåll som en fil i Sorterat. Ägaren tömmer den |
| Musikfil | `Musikfil` | En fil i den delade enheten med id, namn, plats, innehåll (MD5) och taggar |
| Ljudformat | `ljudformat` | MP3, FLAC, M4A/AAC, AIFF, WAV och Ogg, igenkända på ändelsen |
| Taggar | `Taggar` | Genre, artist och titel ur filen. Övriga taggar läses inte |
| Genrelista | `Genrelista` | Genrerna som får finnas i Sorterat, i `config/sortering/genrer.json`. En genre är en mapp, eller en mapp och en undermapp med `/` emellan, som `Radio/Punk`. Den yttre mappen kan själv vara en genre, som `Dance` |
| Genremapp | `genremapp` | En mapp som heter som en genre i genrelistan. I Sorterat ligger genrens låtar i den. I Osorterat, till exempel `Osorterat/Radio/Rock`, ger den filerna genren oavsett genretaggen (FR-013a) |
| Mappningsregel | `Mappningsregel` | Data som översätter en genretagg till en genre |
| Sorteringsplats | `Sorteringsplats` | `<genre>/<artist> - <titel>.<ändelse>` under Sorterat. Är sökvägen från och med `Sorterat/` längre än 140 tecken kortas titeln (FR-008b) |
| Beslut | `Beslut` | Vad tjänsten gör med en fil: flytta, manuell hantering, dubblett, vänta, packa upp |
| Skäl | `Skal` | Varför en fil gick till Manuell hantering eller Dubbletter |
| Krock | `krock` | Sorteringsplatsen är upptagen av en fil med annat innehåll |
| Dubblett | `Dubblett` | En fil med samma MD5 som en fil i Sorterat |
| Väntetid | `vantetid` | Hur länge en fil ska ha legat orörd innan den sorteras, räknat från den senaste av när den skapades och när den ändrades enligt Drive. En fil från Google Drive för datorn har tiderna från datorn och väntar därför oftast inte (FR-002a) |
| Löpnummer | `lopnummer` | ` (2)` före ändelsen när namnet redan finns i Manuell hantering eller Dubbletter |
| Körning | `sortera`, `korning` | Ett varv av tjänsten: en genomgång och besluten för filerna i Osorterat, schemalagt eller manuellt |
| Genomgång | `Genomgang` | Listningen av den delade enheten i början av en körning: mapparna, filerna i Osorterat och indexet |
| Behandling | `behandla` | Det som en körning och en provkörning har gemensamt: konfigurationen, genomgången, besluten i ordning, tidsbudgeten och sammanställningen |
| Flytt | `Flytt` | Filens nya mapp och namn, med ändringsdatumet och märkningen, i ett enda anrop till Drive |
| Upptagen | `upptagen` | Utfallet när en annan körning redan pågår och körningen inte gör något |
| Provkörning | `prov` | En körning som visar besluten utan att ändra något |
| Begränsad körning | `hogst` | En körning som slutar när ett visst antal låtar har lagts i Sorterat, i en slumpmässig ordning som är likadan varje gång |
| Spärren | `SORTERING` | Stoppar en körning utan `--prov` i en miljö där sorteringen inte är påslagen. I läget `begransad` släpps bara en begränsad körning fram |
| Tidsbudget | `tidsbudget` | Hur länge en körning tar nya filer innan den slutar |
| Index | `Index` | Körningens bild av Sorterat: upptagna platser, MD5 och upptagna namn |
| Märkning | `markning` | Egenskaperna (`appProperties`) som tjänsten sätter på en fil: `plats` när den läggs i Sorterat, `urZip` och `zipPost` när den har packats upp ur en zip-fil |
| Skapad genre | `skapadGenre` | En genre utanför genrelistan, som tjänsten har skapat ur en signerad genretagg. Mappen i Sorterat är märkt med `genre=skapad` (FR-016a, R26) |
| Signatur | `signerad` | Genreredigerarens kontrollsumma av genretaggen, som visar att en ny genre är avsiktlig (FR-016b, R26) |
| Felplacerad | `felplacerad` | En fil i Sorterat vars plats inte stämmer med taggarna |
| Revisionslogg | `Revisionslogg` | Loggen över flyttar, manuell hantering, dubbletter, uppackningar och ändrade taggar, sparad 13 månader |
| Revisionsrad | `Revisionsrad` | En post i revisionsloggen |
| Driftpost | `Driftpost` | En post om körningen själv (start, slut, omförsök och fel), utan taggar, sparad 30 dagar |
| Omförsök | `Omforsok` | Ett anrop till Drive som görs om efter ett tillfälligt fel |
| Sammanställning | `Sammanstallning` | Posten som sammanfattar en körning |
| Extern källa | `ExternKalla` | Musikdatabasen som kompletterar saknade taggar (US3, R14) |
