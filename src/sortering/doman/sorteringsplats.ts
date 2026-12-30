// Platsen under Sorterat (FR-001, FR-008b, FR-014, R17 punkt 7 i specs/002-sortering).
import { skapaFilnamn, type Filnamn, type Laten } from "./filnamn.ts";
import type { Genre } from "./genre.ts";
import { antalTecken } from "./namnregler.ts";

/** Den längsta tillåtna sökvägen från och med `Sorterat/`, i tecken (FR-008b). */
const SOKVAGENS_GRANS = 140;

export interface Sorteringsplats {
  readonly genre: Genre;
  readonly filnamn: Filnamn;
}

/** Platsens text, som är nyckeln i indexet: `<genre>/<filnamn>`. */
export const nyckeln = ({ genre, filnamn }: Sorteringsplats): string =>
  `${genre.namn}/${filnamn.namn}`;

/** Platsen, eller null när ingen titel ryms i filnamnet eller i sökvägen (FR-008b). */
export const skapaSorteringsplats = (genre: Genre, laten: Laten): Sorteringsplats | null => {
  const rymsTecken = SOKVAGENS_GRANS - antalTecken(`Sorterat/${genre.namn}/`);
  const filnamn = skapaFilnamn(laten, rymsTecken);
  return filnamn === null ? null : { genre, filnamn };
};
