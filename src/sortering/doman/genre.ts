// Genren ur genrelistan (R17 punkt 6 i specs/002-sortering, FR-003e, FR-013, FR-013a), och genrerna
// som tjänsten skapar ur signerade genretaggar (FR-016a, R26).
import type { Genrelista } from "./konfiguration.ts";
import type { Musikfil } from "./musikfil.ts";
import { mappnamnet } from "./namnregler.ts";

export interface Genre {
  /**
   * Mappens namn i NFC, skrivet som i genrelistan eller, för en skapad genre, som mappen. Efter ett
   * `/` följer en undermapp.
   */
  readonly namn: string;
}

/** Mapparna i Sorterat där en genre kan ligga. De som skapades först står först. */
export interface Genremappar {
  /** Genrerna som tjänsten har skapat (R26 punkt 6). */
  readonly skapade: readonly string[];
  /** Alla mappar i de två översta nivåerna, också de som inte är genrer. */
  readonly mappar: readonly string[];
}

/** Märkningen av mappen för en skapad genre (R26 punkt 5). */
export const GENREMARKNINGEN = { genre: "skapad" } as const;

export const arMarktSomGenre = ({ markning }: Pick<Musikfil, "markning">): boolean =>
  markning["genre"] === GENREMARKNINGEN.genre;

/** Texten som genretaggar och genrer jämförs med: utan yttre blanksteg, i NFC och med gemener. */
export const normaliserad = (text: string): string => text.trim().normalize("NFC").toLowerCase();

/**
 * Som `normaliserad`, och flera blanksteg i rad räknas som ett. Gäller de skapade genrerna och
 * `5 OTHER`, men inte genrelistan och reglerna (R26 punkt 4).
 */
export const medEnkelaBlanksteg = (text: string): string =>
  normaliserad(text).replace(/\s+/gu, " ");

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

/** Om mapparna tillsammans är en av genrerna, utan någon mapp därutöver. */
export const arHelGenremapp = (
  undermappar: readonly string[],
  genrer: readonly string[],
): boolean => {
  const genren = genremappensGenre(undermappar, genrer);
  return genren !== null && antalNivaer(genren.namn) === undermappar.length;
};

/** Genren för genretaggen, genom regeln för taggen när det finns en (FR-013). */
export const genrenFor = (genretagg: string, { genrer, regler }: Genrelista): Genre | null => {
  const regeln = regler.find(({ tagg }) => normaliserad(tagg) === normaliserad(genretagg));
  return matchaGenre(regeln?.genre ?? genretagg, genrer);
};

/** Mappnamnet med stor första bokstav, efter FR-008. Texten har bara gemener. */
const somMappnamn = (text: string): string => {
  const [forsta = "", ...resten] = text;
  return mappnamnet(`${forsta.toUpperCase()}${resten.join("")}`);
};

/**
 * Genren som en genretagg med siffror, blanksteg och text beskriver, annars null (R26 punkt 4). Det
 * första ordet är den yttre mappen och resten är undermappen. Flera blanksteg i rad räknas som ett.
 */
export const genrenUrTaggen = (genretagg: string): Genre | null => {
  const delarna = /^\d+ (?<yttre>\S+)(?: (?<inre>.+))?$/u.exec(
    medEnkelaBlanksteg(genretagg),
  )?.groups;
  if (delarna === undefined) {
    return null;
  }
  const mapparna = [delarna["yttre"], delarna["inre"]].filter((del) => del !== undefined);
  return { namn: mapparna.map(somMappnamn).join("/") };
};

/** Den skapade genren som genretaggen ger samma mapp som, eller är exakt namnet på (FR-016a). */
export const skapadGenreFor = (genretagg: string, skapade: readonly string[]): Genre | null => {
  const sokta = [genretagg, genrenUrTaggen(genretagg)?.namn ?? genretagg].map(medEnkelaBlanksteg);
  const namn = skapade.find((genre) => sokta.includes(medEnkelaBlanksteg(genre)));
  return namn === undefined ? null : { namn: namn.normalize("NFC") };
};

/** Den första av genrerna med samma namn, när skiftläget och `-` mot mellanslag inte räknas. */
export const genreMedSammaNamn = (genre: Genre, genrer: readonly string[]): Genre | null => {
  const jamfort = (namn: string): string => normaliserad(namn).replaceAll("-", " ");
  const namn = genrer.find((en) => jamfort(en) === jamfort(genre.namn));
  return namn === undefined ? null : { namn: namn.normalize("NFC") };
};

/** Genren skriven som mappen som finns, eller med den yttre mappens skrivsätt när bara den finns. */
const medMapparnasSkrivsatt = ({ namn }: Genre, mappar: readonly string[]): Genre => {
  const hela = matchaGenre(namn, mappar);
  if (hela !== null) {
    return hela;
  }
  const [yttre = "", ...inre] = namn.split("/");
  return { namn: [matchaGenre(yttre, mappar)?.namn ?? yttre, ...inre].join("/") };
};

/**
 * Genren för en signerad genretagg som varken listan eller de skapade genrerna känner igen: en som
 * finns med samma namn, annars en ny. Null när taggen inte beskriver någon genre (FR-016a).
 */
export const genrenForSignerad = (
  genretagg: string,
  genrer: readonly string[],
  mappar: readonly string[],
): Genre | null => {
  const genren = genrenUrTaggen(genretagg);
  return genren === null
    ? null
    : (genreMedSammaNamn(genren, genrer) ?? medMapparnasSkrivsatt(genren, mappar));
};

/** Genremapparna när en låt har lagts i genren, som då har en mapp i Sorterat. */
export const medGenren = (
  { skapade, mappar }: Genremappar,
  { namn }: Genre,
  arNy: boolean,
): Genremappar => {
  const [yttre = ""] = namn.split("/");
  const nya = [yttre, namn].filter((mappen) => !mappar.includes(mappen));
  return {
    skapade: arNy ? [...skapade, namn] : skapade,
    mappar: [...mappar, ...new Set(nya)],
  };
};
