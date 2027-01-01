// Filnamnet i Sorterat (FR-008, FR-008a, FR-008b, R17 punkt 7 och 8 i specs/002-sortering).
import {
  antalTecken,
  kortad,
  langden,
  NAMNETS_GRANS,
  tillatetNamn,
  utanOtillatnaTecken,
} from "./namnregler.ts";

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

/** Titeln utan otillåtna tecken, kortad så att hela namnet ryms i 255 byte och i antalet tecken. */
const titelnEfter = (
  inledningen: string,
  { titel, andelse }: Laten,
  rymsTecken: number,
): string => {
  const resten = `${inledningen}.${andelse}`;
  const iByte = kortad(utanOtillatnaTecken(titel.trim()), NAMNETS_GRANS - langden(resten));
  return kortad(iByte, rymsTecken - antalTecken(resten), antalTecken);
};

/**
 * `<artist> - <titel>.<ändelse>`, med alla artister och kommatecken emellan (FR-014). Titeln kortas
 * tills namnet är högst 255 byte och högst så många tecken som ryms i sökvägen (FR-008b). Artisten
 * kortas aldrig. Blir inget kvar av titeln finns inget filnamn, och svaret är null.
 */
export const skapaFilnamn = (laten: Laten, rymsTecken: number): Filnamn | null => {
  const { artister, andelse } = laten;
  const artisterna = artister.map((artist) => artist.trim()).join(", ");
  const inledningen = utanOtillatnaTecken(`${artisterna} - `);
  const titeln = titelnEfter(inledningen, laten, rymsTecken);
  return titeln.trim() === ""
    ? null
    : { namn: `${tillatetNamn(`${inledningen}${titeln}`)}.${andelse}`, andelse };
};
