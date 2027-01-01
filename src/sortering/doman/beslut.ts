// Beslutet för en fil i Osorterat. Kontrollerna görs i ordningen i
// specs/002-sortering/data-model.md, avsnittet Beslut.
import { andelsenUr } from "./filnamn.ts";
import {
  arHelGenremapp,
  genremappensGenre,
  genrenFor,
  genrenForSignerad,
  matchaGenre,
  medEnkelaBlanksteg,
  skapadGenreFor,
  type Genre,
  type Genremappar,
} from "./genre.ts";
import type { Installningar, Konfiguration } from "./konfiguration.ts";
import type { Musikfil } from "./musikfil.ts";
import { ledigtNamn, type Index } from "./platsindex.ts";
import {
  dubblettAv,
  INTE_LJUD,
  krockMed,
  okandGenre,
  OTOLKBAR,
  saknas,
  type Skal,
} from "./skal.ts";
import { nyckeln, skapaSorteringsplats, type Sorteringsplats } from "./sorteringsplats.ts";
import type { Taggar } from "./taggar.ts";

/** Filen i Sorterat som en dubblett har samma innehåll som. */
export interface Dubblettkalla {
  readonly filId: string;
  /** Sökvägen från enhetens rot, med filnamnet. */
  readonly sokvag: string;
}

/** `namn` är det lediga namnet i Manuell hantering för `manuell` och i Dubbletter för `dubblett`. */
export type Beslut =
  | { readonly typ: "vanta" }
  | {
      readonly typ: "flytta";
      readonly plats: Sorteringsplats;
      /** Genrens namn, när låten skapar genren (FR-016a). */
      readonly nyGenre?: string;
    }
  | { readonly typ: "manuell"; readonly skal: Skal; readonly namn: string }
  | {
      readonly typ: "dubblett";
      readonly skal: Skal;
      readonly dubblettAv: Dubblettkalla;
      readonly namn: string;
    };

export interface Underlag {
  readonly fil: Musikfil;
  /** Mapparnas namn i Drive från Osorterat ner till filen, den yttersta först. */
  readonly undermappar: readonly string[];
  /** Null när taggarna inte gick att läsa, eller när formatet inte stämmer med ändelsen. */
  readonly taggar: Taggar | null;
  readonly index: Index;
  /** Utelämnas när Sorterat inte har några mappar. */
  readonly genremappar?: Genremappar;
  readonly konfiguration: Konfiguration;
  readonly nu: Date;
}

/** Taggen som aldrig ger en genre, inte heller med signatur (FR-016a). */
const UTAN_GENRE = "5 OTHER";

const INGA_MAPPAR: Genremappar = { skapade: [], mappar: [] };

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
  if (artister.length === 0) {
    return saknas("artist");
  }
  return titel === null ? saknas("titel") : { genrekalla, artister, titel };
};

type Genreunderlag = Pick<Underlag, "genremappar" | "konfiguration">;

/** Genrelistan följd av de skapade genrerna, så att listan går före vid samma namn. */
const allaGenrer = ({ genremappar = INGA_MAPPAR, konfiguration }: Genreunderlag) => [
  ...konfiguration.genrelista.genrer,
  ...genremappar.skapade,
];

/** Genren för genretaggen: ur listan, bland de skapade eller genom signaturen, i den ordningen. */
const taggensGenre = (
  genretagg: string,
  signerad: boolean,
  underlag: Genreunderlag,
): Genre | null => {
  const { genremappar = INGA_MAPPAR, konfiguration } = underlag;
  if (medEnkelaBlanksteg(genretagg) === medEnkelaBlanksteg(UTAN_GENRE)) {
    return null;
  }
  const kand =
    genrenFor(genretagg, konfiguration.genrelista) ??
    skapadGenreFor(genretagg, genremappar.skapade);
  return kand === null && signerad
    ? genrenForSignerad(genretagg, allaGenrer(underlag), genremappar.mappar)
    : kand;
};

/** Platsen som genremappen och taggarna ger, eller skälet till att det inte finns någon. */
const platsenUr = (taggar: Taggar, underlag: Underlag): Sorteringsplats | Skal => {
  const { fil, undermappar } = underlag;
  const taggarna = fullstandiga(taggar, genremappensGenre(undermappar, allaGenrer(underlag)));
  if ("typ" in taggarna) {
    return taggarna;
  }
  const { genrekalla, artister, titel } = taggarna;
  // Genremappens genre gäller som den är. En genretagg slås upp.
  const genre =
    typeof genrekalla === "string"
      ? (taggensGenre(genrekalla, taggar.signerad, underlag) ?? okandGenre(genrekalla))
      : genrekalla;
  if ("typ" in genre) {
    return genre;
  }
  const andelse = andelsenUr(fil.namn);
  return skapaSorteringsplats(genre, { artister, titel, andelse }) ?? saknas("titel");
};

/** Beslutet för en fil med samma innehåll som en fil i Sorterat, annars null (FR-003a). */
const dubblettbeslutet = ({ fil, index, konfiguration }: Underlag): Beslut | null => {
  const sorterad = index.md5.get(fil.md5);
  if (sorterad === undefined) {
    return null;
  }
  const { filId, plats } = sorterad;
  return {
    typ: "dubblett",
    skal: dubblettAv(plats),
    dubblettAv: { filId, sokvag: `${konfiguration.installningar.mappar.sorterat}/${plats}` },
    namn: ledigtNamn(fil.namn, index.dubbletter),
  };
};

/** Beslutet som taggarna och genremappen ger, för en ljudfil som inte är en dubblett. */
const beslutetUrTaggarna = (underlag: Underlag, manuell: (skal: Skal) => Beslut): Beslut => {
  const { taggar, index } = underlag;
  if (taggar === null) {
    return manuell(OTOLKBAR);
  }
  const plats = platsenUr(taggar, underlag);
  if ("typ" in plats) {
    return manuell(plats);
  }
  if (index.platser.has(nyckeln(plats))) {
    return manuell(krockMed(plats));
  }
  const { namn } = plats.genre;
  return matchaGenre(namn, allaGenrer(underlag)) === null
    ? { typ: "flytta", plats, nyGenre: namn }
    : { typ: "flytta", plats };
};

export const besluta = (underlag: Underlag): Beslut => {
  const { fil, index, konfiguration, nu } = underlag;
  const manuell = (skal: Skal): Beslut => ({
    typ: "manuell",
    skal,
    namn: ledigtNamn(fil.namn, index.manuell),
  });

  const avgjort = avgorUtanTaggar(fil, konfiguration.installningar, nu);
  if (avgjort !== null) {
    return avgjort === "vanta" ? { typ: "vanta" } : manuell(avgjort);
  }
  return dubblettbeslutet(underlag) ?? beslutetUrTaggarna(underlag, manuell);
};

export const harOkandGenre = (beslut: Beslut): boolean =>
  beslut.typ === "manuell" && beslut.skal.typ === "okand-genre";

/**
 * Om beslutet kan bli ett annat när körningen har skapat sina genrer: genren är okänd, eller låten
 * ligger i en mapp i Osorterat som inte i sin helhet är en känd genre. En dubblett förblir en
 * dubblett (R26 punkt 7).
 */
export const kanAndrasAvNyGenre = (underlag: Underlag, beslut: Beslut): boolean => {
  if (beslut.typ === "dubblett") {
    return false;
  }
  const { taggar, undermappar } = underlag;
  const liggerIOkandMapp =
    undermappar.length > 0 && !arHelGenremapp(undermappar, allaGenrer(underlag));
  return harOkandGenre(beslut) || (taggar !== null && liggerIOkandMapp);
};
