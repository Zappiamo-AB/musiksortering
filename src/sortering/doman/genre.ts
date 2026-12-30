// Genren ur genrelistan (R17 punkt 6 i specs/002-sortering, FR-003e, FR-013, FR-013a).
import type { Genrelista } from "./konfiguration.ts";

export interface Genre {
  /** Mappens namn, skrivet som i genrelistan och i NFC. Efter ett `/` följer en undermapp. */
  readonly namn: string;
}

/** Texten som genretaggar och genrer jämförs med: utan yttre blanksteg, i NFC och med gemener. */
export const normaliserad = (text: string): string => text.trim().normalize("NFC").toLowerCase();

/** Genren i listan som genretaggen matchar, eller null när den inte finns där. */
export const matchaGenre = (genretagg: string, genrer: readonly string[]): Genre | null => {
  const namn = genrer.find((genre) => normaliserad(genre) === normaliserad(genretagg));
  return namn === undefined ? null : { namn: namn.normalize("NFC") };
};

const antalNivaer = (genre: string): number => genre.split("/").length;

/**
 * Genren för en fil i en genremapp, eller null när filen inte ligger i en (FR-013a). `undermappar`
 * är mapparna från Osorterat ner till filen, den yttersta först. Genrens namn jämförs nivå för nivå
 * med början av listan, så ett `/` i en mapps namn blir aldrig två nivåer. Passar flera genrer
 * gäller den djupaste.
 */
export const genremappensGenre = (
  undermappar: readonly string[],
  genrer: readonly string[],
): Genre | null => {
  const mapparna = undermappar.map(normaliserad);
  const passande = genrer.filter((genre) =>
    genre.split("/").every((nivan, djup) => normaliserad(nivan) === mapparna[djup]),
  );
  const [namn] = passande.toSorted((en, annan) => antalNivaer(annan) - antalNivaer(en));
  return namn === undefined ? null : { namn: namn.normalize("NFC") };
};

/** Genren för genretaggen, genom regeln för taggen när det finns en (FR-013). */
export const genrenFor = (genretagg: string, { genrer, regler }: Genrelista): Genre | null => {
  const regeln = regler.find(({ tagg }) => normaliserad(tagg) === normaliserad(genretagg));
  return matchaGenre(regeln?.genre ?? genretagg, genrer);
};
