# Information till DJ:arna om musiksorteringen

Texten läggs som README i roten av den delade enheten i Google Drive (R10 punkt 9). Ändra den
här först och kopiera den sedan till Drive, så att repot visar vad DJ:arna har fått.

---

## Så använder du mapparna

**Rätta taggarna och välj genremapp innan du lägger låten i Osorterat.** Den kan sorteras direkt.

**Lägg nya filer i Osorterat.** Programmet tittar där var tionde minut och lägger
filen i Sorterat, i mappen för sin genre, oftast inom en kvart. Mellan 03:00
och 07:00 sorteras inget, och det du lägger efter 02:45 är sorterat senast 07:15. Zip-filer
packas inte upp än, så packa upp dem själv och lägg dit låtarna. Filen behåller sitt innehåll, men den får ett nytt namn: `Artist - Titel`.

**Så är Sorterat ordnat.** Överst ligger House, Dance, Radio och Set, och i dem en mapp per stil, till exempel
`Radio/Rock` och `House/Electro`. `Set/Avslut` är för låtar som avslutar ett set. Låtarna ligger direkt i mappen, i ordning efter artist. Mappen
bestäms av DJ-taggen i låtens genrefält, till exempel `2 RADIO ROCK`. En låt som bara har `2 DANCE`
ligger direkt i Dance. En låt med en vanlig genre, som `Rock`, hamnar i Manuell hantering och
ligger kvar där. Ge den en DJ-tagg och lägg den i Osorterat igen, så sorteras den.

**Välj genre själv med en mapp.** Genren kommer annars från låtens genretagg. Vill du ha en låt i en
annan genre lägger du den i en mapp i Osorterat som heter precis som genremappen i Sorterat, till
exempel `Osorterat/Radio/Rock`, innan den sorteras. För en stil
skapar du båda mapparna: `Osorterat/Rock` räcker inte. `Osorterat/Dance` ger
Dance.
Alla låtar i mappen hamnar i den genren, så ge inte en egen mapp ett sådant namn av misstag. Taggen i filen ändras inte, så DJ-programmet visar fortfarande den gamla genren.

**Skapa en ny genre med Genreredigeraren.** Det är ett program för Mac, och längre ned står hur du
installerar det. Välj låten, tryck `g` och skriv en DJ-tagg som inte finns än, till exempel
`1 HOUSE ORKESTER`. Visas andra genrer ovanför väljer du raden `+ Skapa ny` längst ned med pilarna,
för Enter tar annars den översta. Blev det fel ångrar du med `u`. Programmet visar vilken mapp det blir, här `House/Orkester`, och du bekräftar med
Enter. Lägg sedan låten i Osorterat, så skapas mappen när den sorteras. Låten måste ha artist och titel.
Efter det räcker det att andra låtar har samma DJ-tagg.

Har låten redan den nya taggen, till exempel från Serato, trycker du `g` och väljer den gröna raden
`+ Skapa genren: 1 HOUSE ORKESTER`. Glömmer du det säger programmet till när du flyttar låten till
Osorterat med `o`: Enter skapar genren och flyttar låten, `f` flyttar den ändå och Esc avbryter. Flyttar
du den utan att skapa genren hamnar den troligen i Manuell hantering igen.

En tagg som inte kan bli en genre, som `Deep House`, är gul i listan. Då går det inte att skapa genren, så
avbryt med Esc och byt genre med `g`.

- Taggen börjar med en siffra och ett mellanslag. Det första ordet blir den yttre mappen och resten
  blir undermappen.
- Skriv bindestreck i ord som hör ihop: `3 HIP-HOP` ger `Hip-hop`, men `3 HIP HOP` ger `Hip/Hop`.
- En mapp som du skapar själv i Sorterat blir ingen genre. Det räcker inte heller att skriva en ny tagg
  i Serato eller Rekordbox: då hamnar låten i Manuell hantering.
- Byt inte DJ-taggen i ett annat program innan låten är sorterad, för då skapas inte genren.

**Installera Genreredigeraren.** Google Drive för datorn ska vara igång.

1. Öppna programmet Terminal på din Mac.
2. Klistra in hela raden och tryck Enter:

   ```sh
   curl -fLsS https://raw.githubusercontent.com/Zappiamo-AB/musiksortering/main/verktyg/genreredigerare/installera.sh | sh
   ```

3. Dubbelklicka på *Genreredigeraren* på skrivbordet. Frågar Mac:en om Terminal får öppna filerna i
   Google Drive svarar du ja.

Programmet visar låtarna i Manuell hantering och uppdaterar sig självt när det startar. Avsluta med `q`.
Slutar ikonen att fungera gör du om steg 1 och 2. Hjälper inte det, säg till så hjälper vi dig.

**Importera bara från Sorterat till Serato och Rekordbox, aldrig från Osorterat.** Filerna
flyttas ur Osorterat, så en låt som du har importerat därifrån blir "saknad" i ditt bibliotek
när den har sorterats.

**Gör Sorterat tillgänglig offline.** Synkar du med "Stream files" i Google Drive för datorn
finns filerna inte på datorn förrän du spelar dem, och utan nät kan du inte spela dem. Högerklicka
på Sorterat i Finder och välj *Gör tillgänglig offline* (på engelska *Available offline*) innan en
spelning.

**Flytta inte och byt inte namn på filer i Sorterat.** Alla DJ:s synkar samma mapp, så en flytt
gör att låten blir saknad i allas bibliotek. Programmet flyttar aldrig något i Sorterat. Ligger
en fil fel, säg till.

**Manuell hantering och Dubbletter** är för filer som programmet inte kan sortera, till exempel
när genre, artist eller titel saknas eller genren inte finns, och för filer
som redan finns i Sorterat. Där hanteras de för hand.

**Cue points** som du sätter i Serato sparas i filen för MP3, AIFF, FLAC och M4A och följer
med till de andra DJ:arna när de synkar.

## Så behandlas uppgifterna i musikfilerna

**Vem ansvarar?** Zappiamo AB (org.nr 556933-1803), Elsa Brändströms gata 5, 582 27 Linköping,
djpiggvar@zappiamo.se, är personuppgiftsansvarig.

**Vad händer?** Ett program flyttar filerna du lägger i den osorterade mappen till den sorterade
mappen, ordnade efter genre och med artist och titel i filnamnet. Programmet läser filnamnet och taggarna för genre,
artist och titel. Kommentarer, "encoded by" och omslagsbilder används inte. Drive visar också
vem som senast ändrade en fil.

**Varför?** För att alla DJ:s ska ha samma struktur, kunna synka filerna, dela cue points och
göra spellistor. Den rättsliga grunden är berättigat intresse (artikel 6.1 f i
dataskyddsförordningen).

**Vad sparas?** Varje flytt skrivs i en logg med tid, filnamnet före och efter, mapparna och
taggarna som avgjorde sorteringen. Loggen sparas i 13 månader, övriga tekniska loggar i 30
dagar. Står ditt namn i ett filnamn eller en tagg hamnar det alltså i loggen.

**Vem behandlar uppgifterna åt oss?** Google, för Drive och för servrarna där programmet körs.
Filerna lagras i Europa, och programmet och loggarna i Stockholm.

**Dina rättigheter**: du kan få veta vilka uppgifter som finns om dig, få fel rättade, få
uppgifter raderade och invända mot behandlingen. Kontakta djpiggvar@zappiamo.se. Du kan också
klaga hos Integritetsskyddsmyndigheten (IMY), imy.se.
