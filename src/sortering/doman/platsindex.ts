// Körningens bild av Sorterat, Manuell hantering och Dubbletter (specs/002-sortering/data-model.md
// `Index`, R15 punkt 5, FR-004a).
import type { Beslut } from "./beslut.ts";
import type { Musikfil } from "./musikfil.ts";
import { nyckeln } from "./sorteringsplats.ts";

/** En fil i Sorterat, med sökvägen under Sorterat som den står i Drive. */
export interface SorteradFil {
  readonly filId: string;
  readonly plats: string;
}

/** Nycklarna i `platser` och namnen är i NFC, så att samma text i NFC och NFD räknas som lika (R17 punkt 7). */
export interface Index {
  /** Platsens nyckel och id:t på filen som ligger där. */
  readonly platser: ReadonlyMap<string, string>;
  /**
   * Filen i Sorterat med innehållet. En fil utan MD5 läggs aldrig in, så ett uppslag av null ger
   * ingen fil.
   */
  readonly md5: ReadonlyMap<Musikfil["md5"], SorteradFil>;
  /** De upptagna namnen i Manuell hantering. */
  readonly manuell: ReadonlySet<string>;
  /** De upptagna namnen i Dubbletter. */
  readonly dubbletter: ReadonlySet<string>;
}

interface UpptagenPlats {
  readonly nyckel: string;
  readonly filId: string;
  readonly md5: Musikfil["md5"];
}

export interface Genomgangen {
  /** Av flera filer med samma MD5 gäller den första (FR-003a). */
  readonly platser: readonly UpptagenPlats[];
  readonly manuell: readonly string[];
  readonly dubbletter: readonly string[];
}

/** Texten i NFC, som namn och sökvägar jämförs i. */
export const jamforbar = (text: string): string => text.normalize("NFC");

/** Platsernas filer per MD5. De som redan finns i `tidigare` gäller före de nya. */
const medInnehallet = (platser: readonly UpptagenPlats[], tidigare: Index["md5"]): Index["md5"] =>
  new Map([
    ...platser
      .filter(({ md5 }) => md5 !== null)
      .map(({ md5, filId, nyckel }) => [md5, { filId, plats: nyckel }] as const)
      .toReversed(),
    ...tidigare,
  ]);

export const skapaIndex = ({ platser, manuell, dubbletter }: Genomgangen): Index => ({
  platser: new Map(platser.map(({ nyckel, filId }) => [jamforbar(nyckel), filId])),
  md5: medInnehallet(platser, new Map()),
  manuell: new Set(manuell.map(jamforbar)),
  dubbletter: new Set(dubbletter.map(jamforbar)),
});

/** Indexet efter beslutet. Det tidigare indexet ändras inte. */
export const uppdateraIndex = (
  index: Index,
  { id, md5 }: Pick<Musikfil, "id" | "md5">,
  beslut: Beslut,
): Index => {
  switch (beslut.typ) {
    case "flytta": {
      const nyckel = nyckeln(beslut.plats);
      return {
        ...index,
        platser: new Map([...index.platser, [jamforbar(nyckel), id]]),
        md5: medInnehallet([{ nyckel, filId: id, md5 }], index.md5),
      };
    }
    case "manuell":
      return { ...index, manuell: new Set([...index.manuell, jamforbar(beslut.namn)]) };
    case "dubblett":
      return { ...index, dubbletter: new Set([...index.dubbletter, jamforbar(beslut.namn)]) };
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
