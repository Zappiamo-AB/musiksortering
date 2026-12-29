// Genren ur genrelistan (R17 punkt 6 i specs/002-sortering, FR-003e, FR-013).

export interface Genre {
  /** Skrivet som i genrelistan, i NFC. Namnet är också mappens namn. */
  readonly namn: string;
}

/** Texten som genretaggar och genrer jämförs med: utan yttre blanksteg, i NFC och med gemener. */
export const normaliserad = (text: string): string => text.trim().normalize("NFC").toLowerCase();

/** Genren i listan som genretaggen matchar, eller null när den inte finns där. */
export const matchaGenre = (genretagg: string, genrer: readonly string[]): Genre | null => {
  const namn = genrer.find((genre) => normaliserad(genre) === normaliserad(genretagg));
  return namn === undefined ? null : { namn: namn.normalize("NFC") };
};
