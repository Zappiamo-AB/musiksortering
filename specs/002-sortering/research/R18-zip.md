# R18. Zip-filer i Osorterat (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Krav FR-003b i [spec.md](../spec.md), US1
scenario 9, och kantfallen om en zip i en zip, en lösenordsskyddad eller trasig zip och en
körning som avbryts efter uppackningen.

**Beslut** (punkt 6 är ägarens beslut 2026-12-26, övriga punkter
godkända med planen):

1. **Uppackningen**: zip-filen laddas inte ned i sin helhet. `yauzl` (3.4.0) läser den med
   `fromRandomAccessReader`, där adaptern hämtar byteintervall från Drive som i R17 punkt 1.
   Varje post packas upp som en ström och skickas direkt till en uppladdning i Drive, så
   minnet stannar på 512 MiB (R15 punkt 2) oavsett zip-filens storlek. Varje fil i arkivet
   laddas upp som en ny fil i samma mapp som zip-filen, med namnet utan arkivets mappar. Ligger
   zip-filen i en genremapp får låtarna alltså den genren (FR-013a, ägarens beslut 2026-12-30, #121). Den nya filen får `appProperties` `urZip` (zip-filens id) och `zipPost` (ett
   hashvärde av sökvägen i arkivet). Därefter flyttas zip-filen orörd till
   `Manuell hantering` med skälet "uppackad". Varje uppladdad fil får en revisionsrad
   `uppackad` med zip-filens id och den nya filens id.
2. **Omkörning**: före uppackningen frågar jobbet Drive efter filer med `urZip` lika med
   zip-filens id. En post som redan finns laddas inte upp igen. Avbryts en körning efter
   uppackningen men före flytten av zip-filen gör nästa körning bara flytten. Ingen fil finns
   två gånger.
3. **De uppackade filerna** behandlas i samma körning som andra filer i Osorterat (ljudfiler
   sorteras, annat går till `Manuell hantering` med skälet "inte ett ljudformat"). De undantas
   från väntetiden i den körning som laddade upp dem, som FR-002a säger (ägarens beslut
   2026-12-26 och 2026-12-27 efter agentgranskningen av #69). Undantaget hänger inte på
   märkningen `urZip`: körningen vet själv vilka filer den har laddat upp (R15 punkt 6). En
   uppackad fil som en DJ senare lägger i Osorterat igen väntar som andra filer. De läggs sist i körningens ordning (R15 punkt 5),
   eftersom de skapades under körningen, och hinns de inte med inom tidsbudgeten tas de av nästa
   körning.
4. **Zip i zip**: en zip-fil i arkivet packas inte upp. Den laddas upp till zip-filens mapp som de
   andra posterna, med märkningen `urZip`. Domänens beslut ger en zip med `urZip` beslutet
   `ManuellHantering("zip i zip")` före beslutet `PackaUpp` (datamodellen), så den packas aldrig
   upp i en senare körning.
5. **Går inte att packa upp**: en zip-fil som är trasig, lösenordsskyddad (krypterade poster)
   eller använder en komprimering som `yauzl` inte kan läsa går orörd till `Manuell hantering`
   med skälet "zip går inte att packa upp", och inget laddas upp. Arkivets centrala katalog
   läses och kontrolleras (antal poster, storlekar, kryptering, komprimering) innan något
   laddas upp. Ett fel i en post som upptäcks först under uppackningen (fel kontrollsumma)
   avbryter den postens uppladdning, så ingen ofullständig fil skapas. Zip-filen går då till
   `Manuell hantering` med samma skäl, och posterna som redan har laddats upp sorteras som
   vanligt.
6. **Gränser**: högst 2 GiB packat, högst 4 GiB uppackat och högst 500 poster. En zip över
   gränserna går orörd till `Manuell hantering` med skälet "zip för stor". Storlekarna läses
   ur den centrala katalogen. Ägarens beslut 2026-12-26.

**Motivering**: att ladda upp posterna till Osorterat gör att samma kod sorterar dem som allt
annat. Märkningen med zip-filens id gör uppackningen idempotent utan sparat läge.

**Alternativ som övervägdes**:

- **Lägga posterna direkt på sin plats i Sorterat**: två vägar för samma sortering, och en
  avbruten körning lämnar poster som inte har gått igenom samma kontroller.
- **Packa upp rekursivt**: risk för zip-bomber, och inget behov i specen.
- **Node utan nytt beroende**: Node har `zlib` men ingen läsare för zip-formatet. Att skriva en
  egen är mer kod att granska än ett välkänt bibliotek.

**Nytt beroende** (constitution III): `yauzl` 3.4.0 (MIT), med typerna i `@types/yauzl` 3.4.0
som utvecklingsberoende. Kontrollerat på npm 2026-12-26.

**Inte kontrollerat**: hur `yauzl` 3.4.0 rapporterar krypterade poster, vilka
komprimeringsmetoder det läser, hur `fromRandomAccessReader` används med byteintervall från
Drive, och att en uppladdning till Drive som avbryts mitt i strömmen inte lämnar någon fil. Det prövas med påhittade arkiv i den skiva som bygger zip.
