---
name: "lager-och-kontexter"
description: "Var kod hör hemma i projektet: avgränsade kontexter, lagren doman, tillampning och adaptrar, publicerade moduler och arkitekturkontrollen. Förladdas hos implementeraren och utforskaren."
user-invocable: false
---

# Lager och kontexter

Kraven står i konstitutionen, princip IV (`.specify/memory/constitution.md`), och i
`CLAUDE.md`. Kontexterna, deras ansvar och relationer står i `docs/doman/kontextkarta.md`, och
begreppen i `docs/doman/ordlista.md`. Läs dem där. Den här skillen säger hur du hittar rätt
plats för koden.

## Var hör koden hemma?

Koden ligger i en katalog per kontext med en underkatalog per lager (`src/<kontext>/<lager>/`,
R8 punkt 8). Fråga i den här ordningen:

1. **Vilken kontext äger begreppet?** Slå upp det i ordlistan och kontextkartan. Finns
   begreppet inte i ordlistan är det ett nytt begrepp, och det ska in där i samma PR. Säg
   det till huvudagenten, som skriver ordlistan.
2. **Vilket lager?**

   | Lager | Här ligger | Får importera |
   |-------|-----------|---------------|
   | `doman` | Värdeobjekt, entiteter, aggregat och regler. Ingen I/O | Kontextens egen `doman` och `src/gemensamt/index.ts`. Inga av Nodes inbyggda moduler och inga npm-paket (R8 punkt 8) |
   | `tillampning` | Användningsfall och portar (protokoll som adaptrarna uppfyller) | `doman`, och andra kontexter via deras publicerade modul |
   | `adaptrar` | Externa tjänster, databaser, filer och HTTP (Drive, ljudfilernas taggar, zip, loggen, Cloud Runs körningar, konfigurationen och klockan, se *Portar i Sortering* i kontextkartan). Uppfyller portarna | Kontextens egna `tillampning`, `doman` och `adaptrar` och `src/gemensamt/index.ts`, inte andra kontexter |

3. **Kopplar koden ihop ett användningsfall med adaptrar?** Då hör den hemma i `src/ingangar/`
   (hanterare, kommandon, jobb, den lokala servern). Där ligger ingen affärslogik.
4. **Delas det av alla kontexter?** `src/gemensamt/` är litet med avsikt. Lägg något där bara om
   det redan används av minst två kontexter och inte är ett domänbegrepp som en av dem äger.
   Samma förbud som för `doman` gäller där: inga av Nodes inbyggda moduler och inga
   npm-paket, eftersom `doman` får importera `src/gemensamt/index.ts`.

## Mellan kontexter

- En kontext når en annan bara genom dess publicerade gränssnitt (`src/<kontext>/index.ts`).
  Behöver du något som inte är publicerat där läggs det till i gränssnittet. Importera inte
  ur ett inre lager. Det gäller också `src/gemensamt/`.
- Reglerna som kontrolleras står under *Regler som arkitekturkontrollen tillämpar* i
  kontextkartan. Kontrakten finns i `.dependency-cruiser.cjs`. Typimporter (`import type`)
  räknas inte.
- `make arkitektur` kör kontrollen, och `make check` kör den tillsammans med resten. Ett
  brutet kontrakt rättas genom att flytta koden eller vända beroendet med en port, inte
  genom att ändra kontraktet.

## Namn

Kodnamn är på svenska enligt ordlistan, utan å, ä och ö. Använd ordlistans ord, inte en
synonym och inte det engelska ordet.

## Utanför `src/`

Regler som data (genrelistan, mappningsreglerna och inställningarna) ligger i `config/sortering/`,
infrastrukturen i `infra/` och arbetssättets skript i `scripts/`. Texten till DJ:arna är
`docs/information-till-djs.md`. Skripten som är hooks
använder bara standardbiblioteket.
