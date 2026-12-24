# R11. Benchmark mot liknande system (2026-12-24)

Del av [research för 001-arbetssatt](../research.md). Uppgift T037, issue #2.

**Bakgrund**: Uppstartschecklistan (avsnitt B) frågar vilka liknande system som ska
benchmarkas och vem som läser benchmarken, så att formatet kan väljas. Själva benchmarken görs
i domänens specfas.

**Beslut** (ägarens beslut 2026-12-24):

1. **Systemen**:

   | System | Varför |
   |--------|--------|
   | Seratos bibliotekshantering | Viktig input. DJ:arna spelar i Serato och delar cue points |
   | Rekordbox bibliotekshantering | Viktig input. Det andra DJ-programmet som filerna ska fungera i |
   | Beets | Sorterar och taggar ett musikbibliotek efter regler, från kommandoraden |
   | MusicBrainz Picard | Taggar och byter namn på filer efter MusicBrainz |
   | Lexicon DJ | Bibliotekshantering för DJ:s, synkar mellan DJ-program |

2. **Läsaren** är ägaren. Formatet blir därför Markdown i repot, i
   `specs/<nr>/benchmark.md` för domänens spec.
3. **Strukturen** följer DJ Piggvars benchmark:
   - **System som granskades**: system, typ och vilka källor som lästes, med datum.
   - **Jämförelse**: en tabell per område, till exempel mappstruktur, regler för genre och
     artist, filnamn, taggar som läses och skrivs, dubbletter, vad som händer med cue points
     när en fil flyttas, och hur biblioteket synkas mellan datorer.
   - **Styrkor och svagheter** för Serato och Rekordbox, eftersom sorteringen ska fungera med
     dem.
   - **Luckor i specen och förslag**: varje lucka får en rad med förslaget och var det hamnar i
     specen.
   - **Källor**: dokumentation med datum. Inga riktiga filnamn eller bibliotek från Zappiamos
     Drive (R7, R10).

**Motivering**: Seratos och Rekordbox bibliotek är det som filerna till sist hamnar i. Om
sorteringen bryter deras sökvägar förloras cue points, så deras regler för sökvägar och
taggar väger tyngst. Beets, Picard och Lexicon visar hur andra har löst sortering och taggning.
Ägaren läser själv, så Markdown i repot räcker och granskas i samma PR som specen.

**Alternativ som övervägdes**:

- **Google-dokument eller delbar sida**: behövs om DJ:arna ska läsa. Ägaren läser själv.
- **Fler system** (till exempel Mixed In Key, Traktor): kan läggas till i domänens spec om
  benchmarken visar luckor.
