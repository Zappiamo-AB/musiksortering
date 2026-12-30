# Benchmark: Sortering av musikfiler i Drive

Benchmark för [spec 002](./spec.md) enligt [R11](../001-arbetssatt/research/R11-benchmark.md).
Läsaren är ägaren. Källorna lästes 2026-12-26. Inga riktiga filnamn eller bibliotek från
Zappiamos Drive används (R7, R10).

## System som granskades

| System | Typ | Källor | Anmärkning |
|--------|-----|--------|------------|
| Serato DJ Pro | DJ-program | Holzhaus/serato-tags (fileformats, serato_markers2), Mixxx wiki "Serato Metadata Format" | Tredjepartskällor. Seratos egna supportsidor nekade automatisk läsning (HTTP 403) |
| Rekordbox 6–7 | DJ-program | rekordbox.com FAQ v6, FAQ library-7 och library-sync-7 | Officiella. Manualen (PDF) gick inte att läsa ut. FAQ:n säger inte var cue points lagras |
| Beets | Sorterar och taggar från kommandoraden | beets.readthedocs.io: config, pathformat, cli, tagger, lastgenre, ftintitle | Officiella |
| MusicBrainz Picard | Taggar och byter namn efter MusicBrainz | picard-docs på GitHub (metabrainz/picard-docs): options_filerenaming, options_tags, options_genres | Officiella källfiler. Webbsidorna gav 404 |
| Lexicon DJ | Bibliotekshantering för DJ:s | lexicondj.com/manual: find-lost-tracks, find-tags-and-album-art, find-duplicates, moving-and-renaming-files, sync-serato, sync-rekordbox-xml, watch-folder-and-incoming-tracks | Officiella |

## Jämförelse

### Mappstruktur och filnamn

| System | Förval | Anpassning | Otillåtna tecken |
|--------|--------|------------|------------------|
| Beets | `$albumartist/$album/$track $title`, singlar i `Non-Album/$artist/$title` | Mallar med fält och funktioner (`%first`, `%if`, `%asciify`), olika mallar per fråga | Förvalet ersätter `\ / < > : " ? * |`, styrtecken, inledande punkt och bindestreck och avslutande punkt med `_`, och tar bort inledande och avslutande blanksteg. Längden frågas av filsystemet |
| Picard | Skript för filnamn. Flytt och namnbyte är separata val med samma mall | Flera skript. "Move files when saving" flyttar från en arbetsmapp till en målmapp | Inställning för Windows-kompatibla namn (inte läst i detalj) |
| Lexicon | Bevakad mapp, filer flyttas när de markeras som klara | Tre nivåer undermappar: Genre, BPM, Bitrate, First tag, år och månad. Artist finns inte bland mönstren. Filnamn `%artist% - %title%` | Står inte |
| Serato, Rekordbox | Bryr sig inte om mappar. Biblioteket pekar på sökvägen | — | — |
| **Spec 002** | `Sorterat/<genre>/<artist> - <titel>` (artistmappen togs bort 2026-12-31) | Reglerna som data (FR-016) | Beets förval, gräns 255 byte (FR-008) |

### Regler för genre och artist

| System | Genre | Medverkande artister |
|--------|-------|----------------------|
| Beets (lastgenre) | Från Last.fm. Vitlista (förval på), alias ("dnb" → "drum and bass"), valfritt kanoniseringsträd som ger en överordnad genre, `count` 1 som förval, `min_weight` 10 | ftintitle flyttar "feat. X" från artist till titel. MusicBrainz stil behåller dem i artistfältet |
| Picard | Genrer från MusicBrainz. Bara det MusicBrainz räknar som genrer om folksonomitaggar inte är påslagna. "Minimal genre usage" 90 %, högst 5 genrer, filter med `+` och `-` | Behålls i artistfältet |
| Lexicon | Find Tags hämtar genre från Sonovault eller Beatport och skriver över som förval. Artist och titel ändras aldrig | Står inte |
| **Spec 002** | Bara genrer i genrelistan (FR-003e), mappningsregler oavsett skiftläge och blanksteg (FR-013), första genren avgör (FR-015), regler som data (FR-016) | Hela fältet i filnamnet, ingen artistmapp (FR-014) |

### Taggar som läses och skrivs

| System | Skriver i filen | Bevarar andra taggar |
|--------|-----------------|----------------------|
| Serato | Ja. Cue points, loopar, beatgrid och översikt ligger i filen: ID3v2-ramar av typen GEOB (`Serato Markers2`, `Serato BeatGrid` med flera) i MP3 och AIFF, Vorbis-fält `SERATO_*` i FLAC, atomer `----:com.serato.dj:*` i MP4/M4A, `serato_*` i Ogg. För AAC ligger datan i `_Serato_/Metadata` | — |
| Rekordbox | Står inte i FAQ:n. Byts filändelsen måste filen importeras på nytt, och cue points och analys kan inte användas som de är | — |
| Beets | Ja, ID3v2.4 som förval. `-W` stänger av | Behåller befintliga taggar som inte skrivs över. `from_scratch` (av som förval) rensar allt. Om ramar från DJ-program bevaras står inte |
| Picard | Ja, kan stängas av | "Clear existing tags" tar bort allt. "Preserve these tags" skyddar valda taggar. "Preserve timestamps" behåller ändringstiden |
| Lexicon | Ja, Find Tags laddar ned och skriver omslagsbilder till filerna | Står inte |
| **Spec 002** | Bara genre, artist och titel som saknas (FR-017, FR-018) | Alla andra taggar oförändrade, särskilt cue points (FR-019) |

### Dubbletter

| System | Hur de hittas | Vad som händer |
|--------|---------------|----------------|
| Beets | Artist och titel (låtar), albumartist och album (album) | Fråga, hoppa över, behåll, ta bort, slå ihop eller uppgradera till högre bithastighet |
| Lexicon | Ljudsignatur och taggarna artist och titel | Sämre exemplar arkiveras, raderas inte. Väljer högst bithastighet eller 320 kbps MP3 med flest cue points |
| Rekordbox | Står inte. Cloud Library Sync kan skapa dubbletter när samma låt importeras på flera enheter | — |
| **Spec 002** | Samma MD5 (FR-003a). Samma taggar men annat innehåll ger en krock (FR-003) | `Dubbletter` eller `Manuell hantering`, aldrig radering |

### Vad som händer med cue points när en fil flyttas

| System | Iakttagelse |
|--------|-------------|
| Serato | Cue points för MP3, AIFF, FLAC och M4A följer med filen, eftersom de ligger i taggarna. Biblioteket och crates pekar på sökvägen, så en flyttad fil syns som saknad tills den hittas igen. Det gick inte att läsa i Seratos officiella sidor hur sökningen efter flyttade filer fungerar |
| Rekordbox | En flyttad eller omdöpt fil visas som "File is Missing". Relocate görs för hand eller via sökmappar under Preferences > Advanced > Database. Om cue points finns kvar efter relocate står inte. AlphaTheta varnar för bibliotek som har gått sönder av verktyg som de inte har godkänt |
| Lexicon | Flyttade filer syns som saknade och hittas på filnamn i en vald mapp med undermappar. En full synk krävs efter en flytt så att DJ-programmet får de nya sökvägarna |
| **Spec 002** | Tjänsten flyttar aldrig något i Sorterat (FR-003d), så synkade sökvägar ändras inte |

### Hur biblioteket synkas mellan datorer

| System | Iakttagelse |
|--------|-------------|
| Rekordbox | Cloud Library Sync stöder Dropbox och Google Drive för datorn ("Yes, you can"), med "Stream files" rekommenderat. Hela biblioteket synkas i planen Creative, och i Free och Core högst 20 låtar |
| Lexicon | Skriver direkt i Seratos och Rekordbox databaser. Stöder Rekordbox Cloud Sync |
| Serato | Inte läst (supportsidorna nekade läsning) |
| **Spec 002** | DJ:arna synkar Sorterat med Drive för datorn. Spec 002 säger inget om hur |

## Styrkor och svagheter

**Serato**

- Styrka: cue points ligger i filen för de vanliga formaten, så en DJ som synkar samma fil får
  samma cue points som de andra. Det är grunden för att dela cue points.
- Svaghet: en tjänst som skriver taggar kan radera cue points om den skriver om hela taggblocket
  i stället för att ändra enstaka fält. En DJ som sätter cue points skriver också i filen, och
  då kan den krocka med en ändring från tjänsten.
- Svaghet: biblioteket bygger på sökvägar, så en flytt eller ett namnbyte efter importen gör att
  filen saknas.

**Rekordbox**

- Styrka: stöder Google Drive för datorn som synk, vilket passar DJ:arnas upplägg.
- Svaghet: en ändrad filändelse kräver ny import och tappar cue points och analys. En flyttad
  fil måste hittas igen.
- Svaghet: verktyg som rör biblioteket kan förstöra det enligt AlphaTheta. Tjänsten ska därför
  aldrig röra DJ-programmens bibliotek.

## Luckor i specen och förslag

| Nr | Lucka | Förslag | Var i specen |
|----|-------|---------|--------------|
| B1 | FR-019 säger "cue points och annan data från DJ-program" men inte vilka | Räkna upp Seratos fält per format (GEOB-ramar i MP3 och AIFF, `SERATO_*` i FLAC, `----:com.serato.dj:*` i M4A, `serato_*` i Ogg) och kräv ett test med påhittade filer som har dem | FR-019, US3 scenario 4 |
| B2 | Att skriva en tagg ändrar filens MD5, men princip VIII kontrollerar MD5 före och efter en flytt | Skilj på flytt och taggskrivning: en flytt får inte ändra MD5, en taggskrivning får bara ändra de tre fälten, vilket kontrolleras genom att läsa filen igen | FR-005, nytt krav under US3 |
| B3 | Specen säger inte att tjänsten aldrig byter filändelse eller format | Nytt krav: tjänsten konverterar aldrig ljudformat och behåller filändelsen (med gemener) | Nytt krav under US1 |
| B4 | "En fast regel" för otillåtna tecken (FR-008) | Beets förval som regel (`beets/config_default.yaml`, `replace`): `\ / < > : " ? * |` och styrtecken blir `_`, inledande och avslutande punkt och inledande bindestreck blir `_`, inledande och avslutande blanksteg tas bort. Gräns för namnets längd | FR-008 och ett scenario |
| B5 | Specen säger inte att DJ:arna bara ska importera från Sorterat | Ett antagande och en rad i README för DJ:arna: importera aldrig från Osorterat, eftersom filerna flyttas därifrån | Assumptions, `docs/information-till-djs.md` |
| B6 | Specen säger inte att tjänsten aldrig rör DJ-programmens bibliotek | Utanför omfånget: tjänsten läser och skriver aldrig Seratos eller Rekordbox bibliotek | Assumptions |
| B7 | US3 säger inte hur en genre väljs när MusicBrainz ger flera | Som Picard med "Maximum number of genres" 1: genren med flest röster, och bara sådant som MusicBrainz räknar som genrer, inte folksonomitaggar. Kan styras av samma regler som US2 | FR-017, R14 |
| B8 | US2 har ingen vitlista. En okänd genre ger en ny mapp i Sorterat | Besvarad: Sorterat har bara genrerna i genrelistan, och en okänd genre går till Manuell hantering | FR-003e, FR-013, Clarifications |
| B9 | Dubbletter med olika kodning (samma låt i MP3 och FLAC) | Täcks inte av krocken på samma plats: filändelsen ingår i platsen (FR-001, FR-008a), så MP3 och FLAC av samma låt hamnar bredvid varandra i artistens mapp. Lexicon använder ljudsignatur, men det är mer än vad som behövs nu (YAGNI). Ägaren beslutade 2026-12-26 att båda ligger kvar (rättat efter förgranskningen av PR #68) | Ingen ändring |
| B10 | DJ:ar som synkar med "Stream files" i Drive har inte filerna lokalt vid en spelning utan nät | Information till DJ:arna: gör Sorterat tillgänglig offline. Gäller inte tjänsten | `docs/information-till-djs.md` |
| B11 | En taggskrivning ändrar filens ändringstid, så alla DJ:s laddar ned filen igen | Godtas, eftersom det gäller få filer (bara de som en DJ lade direkt i Sorterat, FR-020) | Ingen ändring |

## Källor

Alla lästes 2026-12-26.

- Serato (tredjepart): github.com/Holzhaus/serato-tags (README, docs/fileformats.md,
  docs/serato_markers2.md), github.com/mixxxdj/mixxx/wiki/Serato-Metadata-Format
- Serato (officiellt, nekade läsning med HTTP 403): support.serato.com artiklarna
  14359604291599, 202310634, 360001652475 och 360001039756
- Rekordbox: rekordbox.com/en/support/faq/v6/, rekordbox.com/en/support/faq/library-7/,
  rekordbox.com/en/support/faq/library-sync-7/
- Beets: beets.readthedocs.io/en/stable/reference/config.html, …/reference/pathformat.html,
  …/reference/cli.html, …/guides/tagger.html, …/plugins/lastgenre.html, …/plugins/ftintitle.html
- Picard: github.com/metabrainz/picard-docs, filerna config/options_filerenaming.rst,
  config/options_tags.rst och config/options_genres.rst
- Lexicon: lexicondj.com/manual/find-lost-tracks, …/find-tags-and-album-art,
  …/find-duplicates, …/moving-and-renaming-f-iles, …/sync-serato, …/sync-rekordbox-xml,
  …/watch-folder-and-incoming-tracks
