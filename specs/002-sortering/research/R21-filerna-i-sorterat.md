# R21. Filerna i Sorterat: felplacerade, utan taggar och taggskrivning (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Krav FR-003d, FR-019a, FR-020 och FR-023 i
[spec.md](../spec.md), och kantfallen om en fil utan genre, artist eller titel direkt i
Sorterat och en DJ som ändrar cue points medan tjänsten skriver en tagg.

**Bakgrund**: FR-023 kräver att sammanställningen tar upp filer i Sorterat som ligger på fel
plats enligt taggarna. Att läsa taggarna i alla filer i Sorterat vid varje körning blir dyrt
när beståndet växer. Specen lämnar till planen om filer utan taggar i Sorterat tas upp och hur
en taggskrivning hålls isär från en DJ som ändrar cue points.

**Beslut** (punkt 3 är ägarens beslut 2026-12-26, övriga punkter
godkända med planen):

1. **Vilka filer som kontrolleras**: en fil i Sorterat vars märkning (`appProperties.plats`,
   R16 punkt 4) stämmer med dess nuvarande mapp och namn har tjänsten själv lagt där och inte
   flyttats sedan, och den kontrolleras inte. Övriga ljudfiler i Sorterat (utan märkning eller
   med en märkning som inte stämmer) läses, och deras taggar jämförs med platsen. Filerna
   ordnas som i R15 punkt 5 och delas i block om högst 200 (gränsen står i inställningarna).
   En körning kontrollerar block nummer *k* = (körningens starttid i minuter sedan 1970,
   heltalsdelat med 10) modulo antalet block. Så kontrolleras alla block i tur och ordning
   utan sparat läge, med 120 körningar per dygn. Kontrollen görs efter filerna i Osorterat
   och bara om tidsbudgeten räcker (R15 punkt 3). Sammanställningen anger vilket block som
   kontrollerades och hur många block det finns.
2. **Sammanställningen** tar upp tre listor om filer i Sorterat (FR-023): *felplacerad* med
   platsen enligt taggarna, *saknar taggar* (genre, artist eller titel saknas) och *okänd
   genre*. En fil i Sorterat flyttas och ändras aldrig (FR-003d).
3. **Taggskrivning i Sorterat (FR-020) byggs inte i spec 002.** Kravet är frivilligt (MAY), och
   filerna utan taggar i Sorterat syns i sammanställningen, så ägaren kan flytta dem till
   Osorterat för hand. Det tar bort risken att tjänsten och en DJ skriver i samma fil samtidigt.
4. **Taggskrivning i Osorterat (US3)**: en fil i Osorterat är inte synkad av någon DJ, eftersom
   DJ:arna bara importerar från Sorterat (README för DJ:arna). Precis före skrivningen läses
   filens `md5Checksum` och `modifiedTime` igen, och de ska vara samma som när taggarna lästes.
   Annars skrivs inget, och filen provas vid nästa körning. Skrivningen gör en ny version av
   filen i Drive (inte en ny fil) och kontrolleras sedan enligt FR-019a. Biblioteket för att
   skriva taggar väljs när R14 är beslutat, innan US3:s uppgifter skrivs.

**Motivering**: märkningen gör kontrollen billig utan sparat läge. Att skjuta upp FR-020 tar
bort det svåraste samtidighetsfallet, och det som DJ:arna lägger direkt i Sorterat syns ändå.

**Alternativ som övervägdes**:

- **Läsa alla filer i Sorterat vid varje körning**: tusentals läsningar var 10:e minut.
- **Kontrollera Sorterat en gång per dygn**: ett schema till, och US4 scenario 3 säger att
  sammanställningen för körningen tar upp filen.
- **Bygga FR-020 nu**: Drive har ingen kontrollerad villkorlig skrivning i det här underlaget,
  så en DJ:s ändring av cue points kan skrivas över mellan läsningen och skrivningen.
