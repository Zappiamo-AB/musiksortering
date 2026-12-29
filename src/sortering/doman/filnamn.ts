// Filnamnet i Sorterat (FR-008, FR-008a, R17 punkt 7 och 8 i specs/002-sortering).
import { kortad, langden, NAMNETS_GRANS, tillatetNamn, utanOtillatnaTecken } from "./namnregler.ts";

export interface Filnamn {
  /** Hela namnet med ändelsen, högst 255 byte i UTF-8. */
  readonly namn: string;
  readonly andelse: string;
}

/** Det som platsen byggs av, utöver genren. */
export interface Laten {
  /** Alla artistvärden i taggen, i ordning. */
  readonly artister: readonly string[];
  readonly titel: string;
  /** Utan punkt och med gemener. */
  readonly andelse: string;
}

/** Ändelsen utan punkt och med gemener, eller en tom text när namnet saknar ändelse. */
export const andelsenUr = (namn: string): string => {
  const punkten = namn.lastIndexOf(".");
  return punkten === -1 ? "" : namn.slice(punkten + 1).toLowerCase();
};

/**
 * `<artist> - <titel>.<ändelse>`, med alla artister och kommatecken emellan (FR-014). Ett för långt
 * namn kortas i titeln. Blir inget kvar av titeln finns inget filnamn, och svaret är null.
 */
export const skapaFilnamn = ({ artister, titel, andelse }: Laten): Filnamn | null => {
  const artisterna = artister.map((artist) => artist.trim()).join(", ");
  const inledningen = utanOtillatnaTecken(`${artisterna} - `);
  const avslutningen = `.${andelse}`;
  const plats = NAMNETS_GRANS - langden(inledningen) - langden(avslutningen);
  const titeln = kortad(utanOtillatnaTecken(titel.trim()), plats);
  if (titeln.trim() === "") {
    return null;
  }
  return { namn: `${tillatetNamn(`${inledningen}${titeln}`)}${avslutningen}`, andelse };
};
