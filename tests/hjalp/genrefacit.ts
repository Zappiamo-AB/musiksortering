// Facit för nya genrer i tests/facit/nya-genrer.json (T218, R26 punkt 10 i specs/002-sortering).
// Genreredigerarens prov i Python läser samma fil.
import { readFileSync } from "node:fs";

interface Genrefacit {
  readonly signaturer: readonly { readonly genretagg: string; readonly signatur: string }[];
  /** Genren som taggen ger, eller null när den inte ger någon. */
  readonly genrer: readonly { readonly genretagg: string; readonly genre: string | null }[];
}

export const GENREFACIT = JSON.parse(
  readFileSync(new URL("../facit/nya-genrer.json", import.meta.url), "utf8"),
) as Genrefacit;

/** Den giltiga signaturen för genretaggen. Den räknas aldrig ut här. */
export const signaturen = (genretagg: string): string => {
  const raden = GENREFACIT.signaturer.find((en) => en.genretagg === genretagg);
  if (raden === undefined) {
    throw new Error(`facit saknar signaturen för "${genretagg}"`);
  }
  return raden.signatur;
};
