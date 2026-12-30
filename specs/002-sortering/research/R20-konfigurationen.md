# R20. Genrelistan, reglerna och inställningarna som data (beslutat med planen, 2026-12-27)

Del av [research för 002-sortering](../research.md). Krav FR-002a, FR-003e, FR-013, FR-016 och
FR-024 i [spec.md](../spec.md), och kantfallet om en mappningsregel som pekar på en genre som
inte finns i genrelistan.

**Beslut** (godkänt med planen):

1. **Filerna**: `config/sortering/genrer.json` (genrelistan och mappningsreglerna för genrer) och
   `config/sortering/installningar.json` (mappnamnen, väntetiden i FR-002a, tidsbudgeten och
   gränserna för zip). Formatet står i
   [contracts/konfiguration.md](../contracts/konfiguration.md). JSON, eftersom Node läser det
   utan beroende och Prettier redan formaterar det.
2. **En källa**: filerna i repot är den enda auktoritativa källan (FR-003e). Kalkylarket i
   Drive är för diskussion. Containern får filerna när den byggs, så en ändrad regel gäller
   från nästa driftsättning, alltså efter merge.
3. **Kontrollen**: `make check` kör en kontroll av konfigurationen. Den underkänner en regel som
   pekar på en genre utanför listan, två regler för samma tagg, en genre som står två gånger
   (efter samma normalisering som i R17 punkt 6) och ett okänt fält. Samma kontroll körs när
   jobbet startar, och ett fel där avslutar körningen innan något flyttas. Kontrollen är en ren
   funktion i domänen med tester.
   Acceptanstesterna kör ingången med en egen påhittad genrelista, så att ägaren kan ändra
   `genrer.json` utan att de ändras (2026-12-31).
4. **Miljöns värden** (den delade enhetens id, projektet, jobbets namn) står i miljövariabler
   på jobbet, som OpenTofu sätter. I CI kommer värdena från miljöhemligheter (R15 punkt 6 i
   001-arbetssatt, R24 punkt 4) och lokalt från filer som git ignorerar (R13 punkt 6). Larmets
   adress står i OpenTofus variabler, som för budgetlarmet (FR-024).
5. **Mapparna**: jobbet hittar mapparna på namn i roten av den delade enheten. Saknas
   `Manuell hantering` eller `Dubbletter` skapas den. Saknas Osorterat eller Sorterat avslutas
   körningen som ett fel, eftersom det tyder på fel enhet eller ett ändrat namn. Finns två
   mappar med samma namn i roten avslutas körningen som ett fel.

**Motivering**: konfigurationen i repot granskas i en PR och har historik. En kontroll i
`make check` gör att en felaktig regel aldrig når prod (FR-013).

**Alternativ som övervägdes**:

- **YAML**: lättare att läsa men kräver ett beroende.
- **Läsa kalkylarket i Drive vid varje körning**: två källor och ingen granskning före
  ändringen. Hur listan ändras smidigare utreds i #58.
- **Skapa Osorterat och Sorterat om de saknas**: döljer ett fel i konfigurationen.
