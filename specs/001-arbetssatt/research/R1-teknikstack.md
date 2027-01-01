# R1. Teknikstacken väljs efter domänen (2026-12-22)

Del av [research för 001-arbetssatt](../research.md).

**Bakgrund**: Språk och molnmiljö ska väljas efter domänen och kraven, inte av vana. Valet görs i
en inledande fas där ägaren och agenten diskuterar stacken, innan domänens spec skrivs.

**Frågor att besvara**:

- Ska samma logik köras på flera ställen, till exempel i webbläsaren och på servern? Då talar
  mycket för samma språk överallt.
- Vilka krav finns på svarstid, kall start och körtid (tjänst, jobb, kommandoradsverktyg)?
- Vilka tjänster behövs (mejl, lagring, CMS, inloggning, språkmodell), och vilka moln har dem?
  Går de att nå utan lagrade nycklar?
- Hur mycket trafik eller data väntas, och vad kostar det när gratisnivåerna har tagit slut?
- Hur väl kan ägaren och granskarna läsa språket, och vilka mål har ägaren med att lära sig?
- Hur väl stödjer verktygen språket: testverktyg, arkitekturkontroll, CodeScene, infrastruktur
  som kod och molnets SDK?

**Beslut** (ägarens beslut 2026-12-22):

- **Språk**: TypeScript på Node.js 24. Ägarens mål är i första hand att lära sig agentisk
  utveckling, och ägaren kan läsa TypeScript. Då kan ägaren bedöma testerna, granskningsfynden
  och koden i ett språk som inte är nytt.
- **Moln och körning**: GCP. Sorteringen körs som ett Cloud Run-jobb som Cloud Scheduler
  startar med jämna mellanrum. Jobbet går igenom den osorterade mappen vid varje körning, så
  inget läge behöver sparas mellan körningarna och ingen lagringstjänst tillkommer. Beslutet
  granskas i domänens plan och kan revideras där, till exempel till Drive-ändringar med en sparad
  `startPageToken` om genomgången blir för långsam eller dyr. Det
  räcker att filerna sorteras inom 15 minuter. Med ett schema behövs ingen publik adress och inga
  aviseringskanaler i Drive som måste förnyas, och en körning kan göras om. Volymen är tusentals
  filer i början och därefter högst 100 per dag. En uppgift i ett Cloud Run-jobb får köras i
  upp till 7 dagar.
- **Region**: `europe-north2` (Stockholm) för Cloud Run och Artifact Registry. Cloud Scheduler
  finns inte i `europe-north2`, och schemat behöver inte ligga i jobbets region. Schemat läggs
  därför i `europe-west1`. Det enda som lagras där är själva schemat, ingen musikdata.
  Loggarna lagras i `europe-north2`. Cloud Logging skapar annars sina buckets i `global`, och
  platsen kan inte ändras i efterhand. Lagringsplatsen sätts därför på organisationsnivå innan
  GCP-projekten skapas (#14).
- **Åtkomst till Drive**: jobbet körs med ett eget tjänstekonto utan lagrade nycklar. Kontot är
  medlem i en delad enhet i Zappiamos Google Workspace. Domänomfattande delegering används inte,
  eftersom den ger bredare åtkomst än som behövs.
- **Bibliotek och verktyg**: `@googleapis/drive` (Googles officiella klient), `music-metadata`
  för taggarna, Vitest för testerna och dependency-cruiser för arkitekturkontrollen. CodeScene
  har fullt stöd för TypeScript.

Underlag, kontrollerat 2026-12-22:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Node-klienten för Drive | Officiell, i underhållsläge: kritiska buggar och säkerhetshål rättas, men nya funktioner tillkommer inte. `@googleapis/drive` 28.0.0 släpptes 2026-12-10 | github.com/googleapis/google-api-nodejs-client, npm |
| `music-metadata` | 13.6.4, MIT. Läser ID3v1–2.4, FLAC, MP4/M4A, AIFF, WAV med flera. Läser också via HTTP-anrop som bara hämtar en del av filen (`parseFromTokenizer`). Kräver Node ≥ 20 | github.com/Borewit/music-metadata, npm |
| Node i Cloud Run | Node.js 24 avvecklas 2028-04-30, Node.js 26 avvecklas 2029-04-30 | docs.cloud.google.com/run/docs/runtimes/function-runtimes |
| Cloud Run-jobb | En uppgift får köras i upp till 168 timmar | docs.cloud.google.com/run/docs/create-jobs |
| Regioner | `europe-north2` finns för Cloud Run och Artifact Registry, men inte för Cloud Scheduler. Schemats region "does not need to match the region used for the Cloud Run job" | docs.cloud.google.com: run/docs/locations, artifact-registry/docs/repositories/repo-locations, scheduler/docs/locations, run/docs/execute/jobs-on-schedule |
| CodeScene | JavaScript och TypeScript har fullt stöd | codescene.io/docs/usage/language-support.html |
| Vitest, dependency-cruiser | Vitest 5.1.2 med inbyggt stöd för TypeScript. dependency-cruiser 18.9.1 kontrollerar beroenden mot egna regler | vitest.dev, github.com/sverweij/dependency-cruiser, npm |
| Cloud Logging | `_Default` och `_Required` skapas i `global`. Platsen för befintliga buckets kan inte ändras. Förvald plats kan sättas för organisationen och gäller projekt som skapas därefter. `europe-north2` stöds | docs.cloud.google.com: logging/docs/regionalized-logs, logging/docs/default-settings, logging/docs/region-support |
| Drive push-aviseringar | Kräver HTTPS. En kanal för `changes` gäller högst en vecka och förnyas inte automatiskt | developers.google.com/workspace/drive/api/guides/push |

Domänkodens språk är skilt från arbetssättets verktyg. Hookar och annan infrastruktur för
arbetssättet är skrivna i Python med bara standardbiblioteket och kräver `python3` 3.12 eller
nyare på maskinen (R9 punkt 9), oavsett domänkodens språk. `Makefile` är det gemensamma
gränssnittet (`install`, `check`, `test`, `e2e`).

**Licens**: All rätt förbehålls (Zappiamo AB). Repot är publikt men har ingen öppen licens
(ägarens beslut 2026-12-22). Undantag: genreredigeraren i `verktyg/genreredigerare/` och dess prov
har licensen GPL-2.0-or-later (R25, ägarens beslut 2027-01-01).

**Alternativ som övervägdes**:

- **Go**: har Googles officiella Drive-klient och fungerar i Cloud Run, och testerna ligger i
  egna filer. Valdes bort eftersom språket är nytt för ägaren. Ägaren skulle då granska i ett
  okänt språk och lära sig två saker samtidigt.
- **Rust**: Google har ingen officiell Drive-klient för Rust, och `google-drive3` är genererad
  av en privatperson och i underhållsläge. (Att Rust saknas bland körtiderna i Cloud Run
  functions spelar ingen roll för ett Cloud Run-jobb, som kör en egen container.)
  Tester i samma fil som koden kan inte delas mellan testskrivaren och implementeraren.
- **Python**: ägaren vill vidga sitt lärande bortom Python.
- **Drive push-aviseringar eller Workspace Events API** i stället för schema: ger sortering inom
  sekunder, men push kräver en publik HTTPS-adress och kanaler som förnyas varje vecka. Om
  Workspace Events är i drift (GA) eller förhandsversion, och om det kan bevaka en enskild mapp,
  har inte kunnat bekräftas. Kan läggas till senare om 15 minuter blir för långsamt.
- **`europe-north1` (Finland)**: samma prisnivå, men Stockholm föredrogs.

*Erfarenhet från DJ Piggvar*: Python och AWS valdes. TypeScript hade troligen gett något mer
framdrift, eftersom prislogiken var gemensam för webbläsare och server. AWS var ett rimligt val.
