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

/** Namnet av inledningen och den kortade titeln, eller null när inget blir kvar av titeln. */
const sammansatt = (inledningen: string, titeln: string, andelse: string): Filnamn | null =>
  titeln.trim() === ""
    ? null
    : { namn: `${tillatetNamn(`${inledningen}${titeln}`)}.${andelse}`, andelse };

/** Titeln utan otillåtna tecken, kortad så att namnet med inledningen ryms i 255 byte. */
const titelnEfter = (inledningen: string, { titel, andelse }: Laten): string =>
  kortad(
    utanOtillatnaTecken(titel.trim()),
    NAMNETS_GRANS - langden(inledningen) - langden(`.${andelse}`),
  );

/**
 * `<artist> - <titel>.<ändelse>`, med alla artister och kommatecken emellan (FR-014). Ett för långt
 * namn kortas i titeln. Blir inget kvar av titeln finns inget filnamn, och svaret är null.
 */
export const skapaFilnamn = (laten: Laten): Filnamn | null => {
  const artisterna = laten.artister.map((artist) => artist.trim()).join(", ");
  const inledningen = utanOtillatnaTecken(`${artisterna} - `);
  return sammansatt(inledningen, titelnEfter(inledningen, laten), laten.andelse);
};

/**
 * `<titel>.<ändelse>`, när sökvägen blir för lång med artisten (FR-008b). Titeln kortas tills hela
 * namnet är högst så många tecken som ryms, och är svaret null ryms ingen titel.
 */
export const skapaFilnamnUtanArtist = (laten: Laten, rymsTecken: number): Filnamn | null => {
  const plats = rymsTecken - antalTecken(`.${laten.andelse}`);
  return sammansatt("", kortad(titelnEfter("", laten), plats, antalTecken), laten.andelse);
};
