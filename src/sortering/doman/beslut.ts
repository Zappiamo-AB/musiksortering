// Beslutet för en fil i Osorterat. Kontrollerna görs i ordningen i
// specs/002-sortering/data-model.md, avsnittet Beslut.
import { andelsenUr } from "./filnamn.ts";
import { genremappensGenre, genrenFor, type Genre } from "./genre.ts";
import type { Genrelista, Installningar, Konfiguration } from "./konfiguration.ts";
import type { Musikfil } from "./musikfil.ts";
import { ledigtNamn, type Index } from "./platsindex.ts";
import { INTE_LJUD, krockMed, okandGenre, OTOLKBAR, saknas, type Skal } from "./skal.ts";
import {
  artistmappenFor,
  nyckeln,
  skapaSorteringsplats,
  type Sorteringsplats,
} from "./sorteringsplats.ts";
import type { Taggar } from "./taggar.ts";

/** För `manuell` är `namn` det lediga namnet i Manuell hantering. */
export type Beslut =
  | { readonly typ: "vanta" }
  | { readonly typ: "flytta"; readonly plats: Sorteringsplats }
  | { readonly typ: "manuell"; readonly skal: Skal; readonly namn: string };

export interface Underlag {
  readonly fil: Musikfil;
  /** Mapparnas namn i Drive från Osorterat ner till filen, den yttersta först. */
  readonly undermappar: readonly string[];
  /** Null när taggarna inte gick att läsa, eller när formatet inte stämmer med ändelsen. */
  readonly taggar: Taggar | null;
  readonly index: Index;
  readonly konfiguration: Konfiguration;
  readonly nu: Date;
}

const MS_PER_MINUT = 60_000;

/**
 * Om filen skapades eller ändrades nyss. En tid längre fram än väntetiden räknas inte, eftersom den
 * kommer från en dator med fel klocka (R15 punkt 8).
 */
const arInomVantetiden = (fil: Musikfil, vantetidMinuter: number, nu: Date): boolean => {
  const vantetiden = vantetidMinuter * MS_PER_MINUT;
  return [fil.skapad, fil.andrad].some((tid) => {
    const alder = nu.getTime() - tid.getTime();
    return alder >= -vantetiden && alder < vantetiden;
  });
};

/** Det som avgörs utan taggarna, eller null när filen är en ljudfil som ska sorteras. */
const avgorUtanTaggar = (
  fil: Musikfil,
  installningar: Installningar,
  nu: Date,
): Skal | "vanta" | null => {
  if (arInomVantetiden(fil, installningar.vantetidMinuter, nu)) {
    return "vanta";
  }
  if (fil.md5 === null) {
    return INTE_LJUD;
  }
  const andelsen = andelsenUr(fil.namn);
  // En zip-fil ligger kvar i Osorterat tills fas 4 (ägarens beslut 2026-12-29).
  if (andelsen === "zip") {
    return "vanta";
  }
  return installningar.ljudandelser.includes(andelsen) ? null : INTE_LJUD;
};

/** Om beslutet beror på taggarna, så att de måste läsas ur filen. */
export const behoverTaggar = (fil: Musikfil, installningar: Installningar, nu: Date): boolean =>
  avgorUtanTaggar(fil, installningar, nu) === null;

interface FullstandigaTaggar {
  /** Genremappens genre, eller genretaggen när filen inte ligger i en genremapp (FR-013a). */
  readonly genrekalla: Genre | string;
  readonly artister: readonly string[];
  readonly titel: string;
}

/** Det som platsen byggs av när inget saknas, annars skälet för det första som saknas. */
const fullstandiga = (
  { genrer, artister, titel }: Taggar,
  genremappen: Genre | null,
): FullstandigaTaggar | Skal => {
  const genrekalla = genremappen ?? genrer[0];
  if (genrekalla === undefined) {
    return saknas("genre");
  }
  if (artistmappenFor(artister) === "") {
    return saknas("artist");
  }
  return titel === null ? saknas("titel") : { genrekalla, artister, titel };
};

/** Genremappens genre som den är, annars genren för genretaggen eller skälet när den är okänd. */
const genrenUr = (genrekalla: Genre | string, genrelista: Genrelista): Genre | Skal =>
  typeof genrekalla === "string"
    ? (genrenFor(genrekalla, genrelista) ?? okandGenre(genrekalla))
    : genrekalla;

/** Platsen som genremappen och taggarna ger, eller skälet till att det inte finns någon. */
const platsenUr = (
  taggar: Taggar,
  { fil, undermappar, konfiguration }: Pick<Underlag, "fil" | "undermappar" | "konfiguration">,
): Sorteringsplats | Skal => {
  const { genrelista } = konfiguration;
  const taggarna = fullstandiga(taggar, genremappensGenre(undermappar, genrelista.genrer));
  if ("typ" in taggarna) {
    return taggarna;
  }
  const { genrekalla, artister, titel } = taggarna;
  const genre = genrenUr(genrekalla, genrelista);
  if ("typ" in genre) {
    return genre;
  }
  const andelse = andelsenUr(fil.namn);
  return skapaSorteringsplats(genre, { artister, titel, andelse }) ?? saknas("titel");
};

export const besluta = (underlag: Underlag): Beslut => {
  const { fil, taggar, index, konfiguration, nu } = underlag;
  const manuell = (skal: Skal): Beslut => ({
    typ: "manuell",
    skal,
    namn: ledigtNamn(fil.namn, index.manuell),
  });

  const avgjort = avgorUtanTaggar(fil, konfiguration.installningar, nu);
  if (avgjort !== null) {
    return avgjort === "vanta" ? { typ: "vanta" } : manuell(avgjort);
  }
  if (taggar === null) {
    return manuell(OTOLKBAR);
  }
  const plats = platsenUr(taggar, underlag);
  if ("typ" in plats) {
    return manuell(plats);
  }
  return index.platser.has(nyckeln(plats)) ? manuell(krockMed(plats)) : { typ: "flytta", plats };
};
