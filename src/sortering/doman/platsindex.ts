// Körningens bild av Sorterat, Manuell hantering och Dubbletter (specs/002-sortering/data-model.md
// `Index`, R15 punkt 5, FR-004a).
import type { Beslut } from "./beslut.ts";
import { nyckeln } from "./sorteringsplats.ts";

/** Nycklarna och namnen är i NFC, så att samma text i NFC och NFD räknas som lika (R17 punkt 7). */
export interface Index {
  /** Platsens nyckel och id:t på filen som ligger där. */
  readonly platser: ReadonlyMap<string, string>;
  /** De upptagna namnen i Manuell hantering. */
  readonly manuell: ReadonlySet<string>;
  /** De upptagna namnen i Dubbletter. */
  readonly dubbletter: ReadonlySet<string>;
}

export interface Genomgangen {
  readonly platser: readonly { readonly nyckel: string; readonly filId: string }[];
  readonly manuell: readonly string[];
  readonly dubbletter: readonly string[];
}

/** Texten i NFC, som namn och sökvägar jämförs i. */
export const jamforbar = (text: string): string => text.normalize("NFC");

export const skapaIndex = ({ platser, manuell, dubbletter }: Genomgangen): Index => ({
  platser: new Map(platser.map(({ nyckel, filId }) => [jamforbar(nyckel), filId])),
  manuell: new Set(manuell.map(jamforbar)),
  dubbletter: new Set(dubbletter.map(jamforbar)),
});

/** Indexet efter beslutet. Det tidigare indexet ändras inte. */
export const uppdateraIndex = (index: Index, filId: string, beslut: Beslut): Index => {
  switch (beslut.typ) {
    case "flytta":
      return {
        ...index,
        platser: new Map([...index.platser, [jamforbar(nyckeln(beslut.plats)), filId]]),
      };
    case "manuell":
      return { ...index, manuell: new Set([...index.manuell, jamforbar(beslut.namn)]) };
    case "vanta":
      return index;
  }
};

/**
 * Namnet, eller namnet med det första lediga löpnumret från 2 före ändelsen. Det jämförs i NFC men
 * behåller sin egen kodning.
 */
export const ledigtNamn = (namn: string, upptagna: ReadonlySet<string>): string => {
  const stammen = namn.replace(/\.[^.]*$/u, "");
  const andelsen = namn.slice(stammen.length);
  let kandidaten = namn;
  for (let lopnummer = 2; upptagna.has(jamforbar(kandidaten)); lopnummer += 1) {
    kandidaten = `${stammen} (${lopnummer.toString()})${andelsen}`;
  }
  return kandidaten;
};
