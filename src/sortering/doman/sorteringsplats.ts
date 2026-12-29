// Platsen under Sorterat (FR-001, FR-014, R17 punkt 7 i specs/002-sortering).
import { skapaFilnamn, type Filnamn, type Laten } from "./filnamn.ts";
import type { Genre } from "./genre.ts";
import { huvudartisten, type Huvudartist } from "./huvudartist.ts";
import { mappnamnet } from "./namnregler.ts";

export interface Sorteringsplats {
  readonly genre: Genre;
  readonly artistmapp: string;
  readonly filnamn: Filnamn;
}

/** Artistens mapp, eller en tom text när inget blir kvar av namnet. */
export const skapaArtistmapp = (huvudartist: Huvudartist): string => mappnamnet(huvudartist.namn);

/** Platsen, eller null när låten inte kan få ett filnamn med titel. */
export const skapaSorteringsplats = (genre: Genre, laten: Laten): Sorteringsplats | null => {
  const filnamn = skapaFilnamn(laten);
  return filnamn === null
    ? null
    : { genre, artistmapp: skapaArtistmapp(huvudartisten(laten.artist)), filnamn };
};

/** Platsens text, som är nyckeln i indexet: `<genre>/<artistmapp>/<filnamn>`. */
export const nyckeln = ({ genre, artistmapp, filnamn }: Sorteringsplats): string =>
  `${genre.namn}/${artistmapp}/${filnamn.namn}`;
