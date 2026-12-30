// Konfigurationen i config/sortering/ och kontrollen av den (R20 punkt 3, FR-013,
// specs/002-sortering/contracts/konfiguration.md).
import { antal, lista, objekt, text } from "./falt.ts";
import { normaliserad } from "./genre.ts";
import { mappnamnet } from "./namnregler.ts";

export interface Mappningsregel {
  readonly tagg: string;
  readonly genre: string;
}

/** Innehållet i `genrer.json`. */
export interface Genrelista {
  readonly genrer: readonly string[];
  readonly regler: readonly Mappningsregel[];
}

export interface Schema {
  readonly intervallMinuter: number;
  /** Klockslagen då pausen börjar och slutar, till exempel `03:00`. */
  readonly pausFran: string;
  readonly pausTill: string;
  readonly tidszon: string;
}

/** Innehållet i `installningar.json`. */
export interface Installningar {
  readonly mappar: {
    readonly osorterat: string;
    readonly sorterat: string;
    readonly manuell: string;
    readonly dubbletter: string;
  };
  readonly schema: Schema;
  readonly vantetidMinuter: number;
  readonly tidsbudgetMinuter: number;
  readonly kontrolleraISorteratPerKorning: number;
  readonly ljudandelser: readonly string[];
  readonly zip: {
    readonly packatMaxGiB: number;
    readonly uppackatMaxGiB: number;
    readonly posterMax: number;
  };
}

export interface Konfiguration {
  readonly genrelista: Genrelista;
  readonly installningar: Installningar;
}

/** Filernas innehåll, som är JSON men i övrigt okontrollerat. */
export interface Filerna {
  readonly genrer: unknown;
  readonly installningar: unknown;
}

export type Kontrollsvar =
  | { readonly giltig: true; readonly konfiguration: Konfiguration }
  | { readonly giltig: false; readonly fel: readonly string[] };

const GENRELISTANS_FALT = objekt({
  genrer: lista(text),
  regler: lista(objekt({ tagg: text, genre: text })),
});

const INSTALLNINGARNAS_FALT = objekt({
  mappar: objekt({ osorterat: text, sorterat: text, manuell: text, dubbletter: text }),
  schema: objekt({ intervallMinuter: antal, pausFran: text, pausTill: text, tidszon: text }),
  vantetidMinuter: antal,
  tidsbudgetMinuter: antal,
  kontrolleraISorteratPerKorning: antal,
  ljudandelser: lista(text),
  zip: objekt({ packatMaxGiB: antal, uppackatMaxGiB: antal, posterMax: antal }),
});

/** Texterna som redan har stått tidigare i listan, efter normaliseringen. */
const upprepade = (texterna: readonly string[]): readonly string[] => {
  const normaliserade = texterna.map(normaliserad);
  return texterna.filter((en, nummer) => normaliserade.indexOf(normaliserad(en)) !== nummer);
};

const kanVaraMapp = (namn: string): boolean =>
  namn !== "" && mappnamnet(namn) === namn.normalize("NFC");

/** Genren är en mapp, eller en mapp och en undermapp med `/` emellan. */
const kanVaraMappar = (genre: string): boolean => {
  const delarna = genre.split("/");
  return delarna.length <= 2 && delarna.every(kanVaraMapp);
};

/** Genrerna vars yttre mapp själv är en genre, så att artister och genrer skulle ligga blandade. */
const iEnGenresMapp = (genrer: readonly string[]): readonly string[] => {
  const normaliserade = genrer.map(normaliserad);
  return genrer.filter((genre) =>
    normaliserade.some((en) => normaliserad(genre).startsWith(`${en}/`)),
  );
};

/** Den yttre mappen för en genre i en undermapp, i NFC som mappen skrivs. */
const yttreMappen = (genre: string): string => genre.slice(0, genre.indexOf("/")).normalize("NFC");

/** Genrerna i samma yttre mapp, för varje yttre mapp som inte skrivs likadant i alla. */
const medOlikaYttreMapp = (genrer: readonly string[]): readonly (readonly string[])[] => {
  const iUndermappar = genrer.filter((genre) => genre.includes("/"));
  const perMapp = Map.groupBy(iUndermappar, (genre) => normaliserad(yttreMappen(genre)));
  return [...perMapp.values()].filter((iMappen) => new Set(iMappen.map(yttreMappen)).size > 1);
};

const genrernasFel = (genrer: readonly string[]): readonly string[] => [
  ...(genrer.length === 0 ? ["genrer ska ha minst en genre"] : []),
  ...upprepade(genrer).map((genre) => `genren "${genre}" står två gånger`),
  ...genrer
    .filter((genre) => !kanVaraMappar(genre))
    .map((genre) => `genren "${genre}" går inte att använda som mappnamn (FR-008)`),
  ...iEnGenresMapp(genrer).map((genre) => `genren "${genre}" ligger i en mapp som är en genre`),
  ...medOlikaYttreMapp(genrer).map(
    (iMappen) => `den yttre mappen skrivs olika i genrerna "${iMappen.join('", "')}"`,
  ),
];

const reglernasFel = ({ genrer, regler }: Genrelista): readonly string[] => {
  const normaliserade = genrer.map(normaliserad);
  const taggarna = regler.map(({ tagg }) => tagg);
  return [
    ...regler
      .filter(({ genre }) => !genrer.includes(genre))
      .map(({ tagg, genre }) => `regeln för "${tagg}" pekar på "${genre}", som inte är en genre`),
    ...upprepade(taggarna).map((tagg) => `taggen "${tagg}" har två regler`),
    ...taggarna
      .filter((tagg) => normaliserade.includes(normaliserad(tagg)))
      .map((tagg) => `taggen "${tagg}" har en regel men är en genre i listan`),
  ];
};

/** Fälten först. Reglerna för värdena kontrolleras bara när fälten är rätt. */
const genrelistansFel = (innehall: unknown): readonly string[] => {
  const faltfel = GENRELISTANS_FALT(innehall, "genrer.json");
  if (faltfel.length > 0) {
    return faltfel;
  }
  const genrelista = innehall as Genrelista;
  return [...genrernasFel(genrelista.genrer), ...reglernasFel(genrelista)].map(
    (fel) => `genrer.json: ${fel}`,
  );
};

const HEL_TIMME = /^(?:[01]\d|2[0-3]):00$/u;

const schematsFel = (schema: Schema): readonly string[] => [
  ...(60 % schema.intervallMinuter === 0
    ? []
    : ["installningar.json: schema.intervallMinuter ska dela 60"]),
  ...(["pausFran", "pausTill"] as const)
    .filter((falt) => !HEL_TIMME.test(schema[falt]))
    .map((falt) => `installningar.json: schema.${falt} ska vara en hel timme, till exempel 03:00`),
];

const installningarnasFel = (innehall: unknown): readonly string[] => {
  const faltfel = INSTALLNINGARNAS_FALT(innehall, "installningar.json");
  return faltfel.length > 0 ? faltfel : schematsFel((innehall as Installningar).schema);
};

/** Konfigurationen när filerna följer kontraktet, annars en mening per fel. */
export const kontrolleraKonfigurationen = ({ genrer, installningar }: Filerna): Kontrollsvar => {
  const fel = [...genrelistansFel(genrer), ...installningarnasFel(installningar)];
  if (fel.length > 0) {
    return { giltig: false, fel };
  }
  return {
    giltig: true,
    konfiguration: {
      genrelista: genrer as Genrelista,
      installningar: installningar as Installningar,
    },
  };
};
