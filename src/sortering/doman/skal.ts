// Skälen till att en fil inte sorteras. Typerna och texterna står i
// specs/002-sortering/contracts/revisionslogg.md.
import { nyckeln, type Sorteringsplats } from "./sorteringsplats.ts";

export interface Skal {
  readonly typ: "inte-ljud" | "saknas" | "okand-genre" | "krock" | "otolkbar" | "dubblett";
  readonly text: string;
}

export const INTE_LJUD: Skal = { typ: "inte-ljud", text: "inte ett ljudformat" };

export const OTOLKBAR: Skal = { typ: "otolkbar", text: "går inte att tolka" };

export const saknas = (falt: "genre" | "artist" | "titel"): Skal => ({
  typ: "saknas",
  text: `${falt} saknades`,
});

export const okandGenre = (genretagg: string): Skal => ({
  typ: "okand-genre",
  text: `okänd genre: ${genretagg}`,
});

export const krockMed = (plats: Sorteringsplats): Skal => ({
  typ: "krock",
  text: `krock med ${nyckeln(plats)}`,
});

/** `plats` är sökvägen under Sorterat. */
export const dubblettAv = (plats: string): Skal => ({
  typ: "dubblett",
  text: `dubblett av ${plats}`,
});
