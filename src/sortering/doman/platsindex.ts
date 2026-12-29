// Körningens bild av Sorterat, Manuell hantering och Dubbletter (specs/002-sortering/data-model.md
// `Index`, R15 punkt 5, FR-004a).
import type { Beslut } from "./beslut.ts";
import { nyckeln } from "./sorteringsplats.ts";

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

export const skapaIndex = ({ platser, manuell, dubbletter }: Genomgangen): Index => ({
  platser: new Map(platser.map(({ nyckel, filId }) => [nyckel, filId])),
  manuell: new Set(manuell),
  dubbletter: new Set(dubbletter),
});

/** Indexet efter beslutet. Det tidigare indexet ändras inte. */
export const uppdateraIndex = (index: Index, filId: string, beslut: Beslut): Index => {
  switch (beslut.typ) {
    case "flytta":
      return { ...index, platser: new Map([...index.platser, [nyckeln(beslut.plats), filId]]) };
    case "manuell":
      return { ...index, manuell: new Set([...index.manuell, beslut.namn]) };
    case "vanta":
      return index;
  }
};

/** Namnet, eller namnet med det första lediga löpnumret från 2 före ändelsen. */
export const ledigtNamn = (namn: string, upptagna: ReadonlySet<string>): string => {
  const stammen = namn.replace(/\.[^.]*$/u, "");
  const andelsen = namn.slice(stammen.length);
  let kandidaten = namn;
  for (let lopnummer = 2; upptagna.has(kandidaten); lopnummer += 1) {
    kandidaten = `${stammen} (${lopnummer.toString()})${andelsen}`;
  }
  return kandidaten;
};
