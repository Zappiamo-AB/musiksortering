# R14. Extern källa för taggar som saknas (öppen, 2026-12-26)

Del av [research för 002-sortering](../research.md). Krav FR-017 i [spec.md](../spec.md).

**Bakgrund**: US3 kompletterar genre, artist eller titel som saknas genom att slå upp filen i en
extern musikdatabas. Ägaren har sagt ja till en extern källa (2026-12-26). Källan ska vara
billig (kostnadsmålet är 10 kr per månad, princip VII), tillåta användning i ett internt
verktyg i ett företag, tillåta att svaret skrivs till filen och skicka så lite personuppgifter
som möjligt. I dag är bara Google biträde, och uppgifterna lämnar inte Zappiamos Workspace och
GCP-projekt (R10). Beslutet krävs innan US3 byggs. US1, US2 och US4 påverkas inte.

**Frågor att besvara**:

1. Räknar AcoustID och MetaBrainz ett internt verktyg utan intäkter som icke-kommersiellt bruk?
   Frågan ställs till båda per mejl av ägaren. **AcoustID besvarad 2026-12-26**: AcoustID kallar
   internt kommersiellt bruk en gråzon, men tjänsten får användas gratis för det första
   beståndet och därefter för upp till ungefär 1 000 sökningar per månad. Behövs fler erbjuds
   en plan för 10 euro per månad för upp till 200 000 sökningar. Ägaren har tackat ja till
   gränserna. Källa: mejl från AcoustID till ägaren 2026-12-26, sparat utanför repot.
   Följd för US3: tjänsten måste hålla sig under 1 000 uppslag per månad efter det första
   beståndet, eftersom 10 euro per månad är över kostnadsmålet (princip VII). Hur gränsen
   räknas utan sparat läge bestäms i planen för US3. MetaBrainz har inte svarat.
2. ~~Räknas genrer i MusicBrainz till kärndatan eller till den kompletterande datan?~~
   Besvarad 2026-12-26: listan över genrer är CC0, men kopplingen mellan en genre och en låt
   eller artist är kompletterande data (CC BY-NC-SA 3.0). Tjänsten behöver kopplingen.
3. Är ett uppslag på artist och titel en överföring av personuppgifter till tredje land, och i så
   fall med vilket stöd (GDPR kapitel V)? Källa krävs.
4. Vad säger Apples fullständiga villkor för iTunes Search API om att spara metadata och skriva
   den till en fil?
5. Vilka nya hemligheter (nycklar) tillkommer, och hur roteras de?

**Underlag**, kontrollerat 2026-12-26:

| Tjänst | Genre | Kostnad och villkor | Var uppgifterna hamnar | Källa |
|--------|-------|---------------------|------------------------|-------|
| AcoustID (ljudfingeravtryck) och MusicBrainz (via id) | Ja, via MusicBrainz | Nyckel krävs, och från 2027-01-01 också en användarnyckel. 3 anrop per sekund. Gratis för icke-kommersiellt bruk, annars 50 euro per månad (1 miljon sökningar) | AcoustID OÜ, Tallinn, Estland. Inga namn skickas, bara avtryck och id | acoustid.org/webservice, acoustid.biz |
| MusicBrainz (artist och titel) | Ja, ur användartaggar. Taggarna ligger i den härledda dumpen (CC BY-NC-SA 3.0), kärndatan är CC0 | Gratis. 1 anrop per sekund i snitt, User-Agent med kontaktuppgift krävs. "Non-commercial use of our data remains free", kommersiellt bruk definieras inte | MetaBrainz Foundation, grundad i Kalifornien, 501(c)(3). Land anges inte på sidorna. Artistens namn skickas | musicbrainz.org/doc/Genre, musicbrainz.org/doc/About/Data_License, musicbrainz.org/doc/MusicBrainz_Database/Download, musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting, metabrainz.org/about, metabrainz.org/privacy |
| MetaBrainz nivåer för stöd | — | Icke-kommersiellt: "personal use and university course assignment use". Kommersiellt: "a company with a current revenue stream or an expected revenue stream". Bronze 100 dollar per månad för publika produkter. Internt bruk utan intäkter nämns inte | — | musicbrainz.org/doc/General_FAQ, musicbrainz.org/doc/MusicBrainz_Database, metabrainz.org/supporters/account-type, metabrainz.org/social-contract |
| Apple iTunes Search API | Ja, `primaryGenreName` per låt, grova genrer | Ingen nyckel. Ungefär 20 anrop per minut. Villkoren på sidan gäller bara förhandslyssningar och omslag, inte metadata | Apple Inc., USA. Artistens namn skickas | performance-partners.apple.com/search-api |
| Deezer | Anges inte | Bara privat och icke-kommersiellt bruk, och lokala kopior av metadata är förbjudna | Deezer SA, Paris, Frankrike | developers.deezer.com/termsofuse |
| Discogs, Last.fm | Inte kontrollerat | Sidorna nekade automatisk läsning | Inte kontrollerat | — |

**Förslag** (inte beslutat): AcoustID och MusicBrainz via id om båda svarar att internt bruk
är icke-kommersiellt, eftersom inga namn då skickas och kostnaden blir noll. Annars iTunes
Search API efter att villkoren och överföringen till USA har bedömts. Deezer går inte, eftersom
svaret inte får sparas i filen.

**Beslut**: öppet.
