// Den publicerade modulen för Sortering (docs/doman/kontextkarta.md): användningsfallen och portarna
// som de behöver. Adaptrarna kopplas ihop med dem i src/ingangar/.
export { sortera } from "./tillampning/korning.ts";
export type {
  Driftlogg,
  Drive,
  DriveLasbar,
  Klocka,
  Konfigurationslasare,
  Korningar,
  Slutkod,
} from "./tillampning/portar.ts";
export { provkor } from "./tillampning/provkorning.ts";
