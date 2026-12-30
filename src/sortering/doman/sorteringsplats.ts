// Platsen under Sorterat (FR-001, FR-008b, FR-014, R17 punkt 7 i specs/002-sortering).
import { skapaFilnamn, skapaFilnamnUtanArtist, type Filnamn, type Laten } from "./filnamn.ts";
import type { Genre } from "./genre.ts";
import { huvudartisten, type Huvudartist } from "./huvudartist.ts";
import { antalTecken, mappnamnet } from "./namnregler.ts";

/** Den längsta tillåtna sökvägen från och med `Sorterat/`, i tecken (FR-008b). */
const SOKVAGENS_GRANS = 140;

/** Så många tecken av sökvägen som är kvar till platsens nyckel. */
const NYCKELNS_GRANS = SOKVAGENS_GRANS - antalTecken("Sorterat/");

export interface Sorteringsplats {
  readonly genre: Genre;
  readonly artistmapp: string;
  readonly filnamn: Filnamn;
}

/** Artistens mapp, eller en tom text när inget blir kvar av namnet. */
export const skapaArtistmapp = (huvudartist: Huvudartist): string => mappnamnet(huvudartist.namn);

/** Mappen för låtens artister: den första avgör, och utan artist är texten tom (FR-014). */
export const artistmappenFor = (artister: readonly string[]): string =>
  skapaArtistmapp(huvudartisten(artister[0] ?? ""));

/** Platsens text, som är nyckeln i indexet: `<genre>/<artistmapp>/<filnamn>`. */
export const nyckeln = ({ genre, artistmapp, filnamn }: Sorteringsplats): string =>
  `${genre.namn}/${artistmapp}/${filnamn.namn}`;

const rymsISokvagen = (plats: Sorteringsplats): boolean =>
  antalTecken(nyckeln(plats)) <= NYCKELNS_GRANS;

/**
 * Platsen, eller null när låten inte kan få ett filnamn med titel. Artisten utelämnas ur filnamnet
 * när sökvägen är för lång, och när ingen titel ryms i filnamnets 255 byte tillsammans med den.
 * Är sökvägen för lång också utan artisten kortas titeln (FR-008b).
 */
export const skapaSorteringsplats = (genre: Genre, laten: Laten): Sorteringsplats | null => {
  const mappen = { genre, artistmapp: artistmappenFor(laten.artister) };
  const medArtist = skapaFilnamn(laten);
  if (medArtist !== null && rymsISokvagen({ ...mappen, filnamn: medArtist })) {
    return { ...mappen, filnamn: medArtist };
  }
  const mappensTecken = antalTecken(`${genre.namn}/${mappen.artistmapp}/`);
  const utanArtist = skapaFilnamnUtanArtist(laten, NYCKELNS_GRANS - mappensTecken);
  return utanArtist === null ? null : { ...mappen, filnamn: utanArtist };
};
