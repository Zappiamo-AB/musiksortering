// Röktestets anrop till Cloud Run och Cloud Logging med fetch: jobbet startas, just den körningen
// följs tills den är klar och dess poster läses (specs/002-sortering/research/R24, punkt 8 och 12).
import { isDeepStrictEqual } from "node:util";

import { anropetsGrans, lasKroppen, Roktestfel, type Hamta, type Klockan } from "./anrop.ts";

const CLOUD_RUN = "https://run.googleapis.com/v2";
const CLOUD_LOGGING = "https://logging.googleapis.com/v2/entries:list";
const REGIONEN = "europe-north2";
const JOBBET = "sortering";
const KORNINGENS_GRANS_MS = 60_000;
const POSTERNAS_GRANS_MS = 20_000;
/** Så många poster som Cloud Logging högst svarar med. Utan värdet är det 50. */
const POSTERNAS_ANTAL = 1_000;
const MELLAN_FRAGORNA_MS = 2_000;

export interface Molnet {
  /** En token med scopet cloud-platform, en annan än den för Drive. */
  readonly token: string;
  readonly projekt: string;
  readonly hamta: Hamta;
  readonly klocka: Klockan;
}

export interface Korningen {
  readonly namn: string;
  readonly lyckad: boolean;
}

interface Anrop {
  readonly steg: string;
  readonly tjanst: "Cloud Run" | "Cloud Logging";
  readonly adress: string;
  /** Med en kropp är anropet en POST, annars en läsning med GET. */
  readonly kropp?: object;
  /** Anropet avbryts senast då, i millisekunder sedan 1970. */
  readonly senast: number;
}

interface Execution {
  readonly completionTime?: string;
  /** Saknas i svaret när talet är 0. */
  readonly succeededCount?: number;
}

/** Fälten som revisionsraden för filen ska ha (specs/002-sortering/contracts/revisionslogg.md). */
export type Revisionsraden = Readonly<Record<string, unknown>> & { readonly filId: string };

/** Vilka av körningens poster som fanns i loggen. */
export interface Posterna {
  readonly driftposter: boolean;
  readonly revisionsrad: boolean;
}

type Post = Readonly<Record<string, unknown>>;

const nuMs = ({ klocka }: Molnet): number => klocka.nu().getTime();

const anropa = (molnet: Molnet, { steg, tjanst, adress, kropp, senast }: Anrop) => {
  const svaret = molnet.hamta(adress, {
    ...(kropp === undefined ? {} : { method: "POST", body: JSON.stringify(kropp) }),
    headers: { authorization: `Bearer ${molnet.token}`, "content-type": "application/json" },
    signal: anropetsGrans(molnet.klocka, senast),
  });
  return lasKroppen({ steg, tjanst }, svaret);
};

/** Frågar tills svaret finns, eller undefined när nästa fråga skulle komma för sent. */
const fragaTills = async <T>(
  molnet: Molnet,
  senast: number,
  fraga: () => Promise<T | undefined>,
): Promise<T | undefined> => {
  let svar = await fraga();
  while (svar === undefined && nuMs(molnet) + MELLAN_FRAGORNA_MS < senast) {
    await molnet.klocka.vanta(MELLAN_FRAGORNA_MS);
    svar = await fraga();
  }
  return svar;
};

const jobbetsAdress = ({ projekt }: Molnet): string =>
  `${CLOUD_RUN}/projects/${projekt}/locations/${REGIONEN}/jobs/${JOBBET}`;

/** Startar jobbet och svarar med körningens korta namn, som driftposterna har i `korning`. */
const startaJobbet = async (molnet: Molnet, senast: number): Promise<string> => {
  const steg = "starta jobbet";
  const svar = (await anropa(molnet, {
    steg,
    tjanst: "Cloud Run",
    adress: `${jobbetsAdress(molnet)}:run`,
    kropp: {},
    senast,
  })) as { readonly metadata?: { readonly name?: string } };
  const namn = svar.metadata?.name?.split("/").at(-1);
  if (namn === undefined) {
    throw new Roktestfel(steg, "svaret från Cloud Run saknar körningen");
  }
  return namn;
};

/** Startar jobbet och väntar på just den körningen, högst 60 sekunder och aldrig efter `sistaTiden`. */
export const korJobbet = async (molnet: Molnet, sistaTiden: number): Promise<Korningen> => {
  const senast = Math.min(nuMs(molnet) + KORNINGENS_GRANS_MS, sistaTiden);
  const namn = await startaJobbet(molnet, senast);
  const steg = "köra jobbet";
  const klar = await fragaTills(molnet, senast, async () => {
    const korningen = (await anropa(molnet, {
      steg,
      tjanst: "Cloud Run",
      adress: `${jobbetsAdress(molnet)}/executions/${namn}`,
      senast,
    })) as Execution;
    return korningen.completionTime === undefined ? undefined : korningen;
  });
  if (klar === undefined) {
    throw new Roktestfel(steg, "körningen var inte klar i tid");
  }
  // Jobbet har en uppgift, som lyckas bara med slutkod 0.
  return { namn, lyckad: klar.succeededCount === 1 };
};

const harAlla = (posten: Post, falten: Post): boolean =>
  Object.entries(falten).every(([namn, varde]) => isDeepStrictEqual(posten[namn], varde));

/** Om driftposterna för start och slut med slutkod 0 och den väntade revisionsraden finns. */
const bedom = (posterna: readonly Post[], raden: Revisionsraden): Posterna => {
  const finns = (falten: Post): boolean => posterna.some((posten) => harAlla(posten, falten));
  return {
    driftposter:
      finns({ logg: "drift", handelse: "start" }) &&
      finns({ logg: "drift", handelse: "slut", slutkod: 0 }),
    revisionsrad: finns({ logg: "revision", ...raden }),
  };
};

/**
 * Vilka av körningens driftposter och filens revisionsrad som syns i loggen. Väntar på dem i högst
 * 20 sekunder och aldrig efter `sistaTiden`.
 */
export const lasPosterna = async (
  molnet: Molnet,
  { namn }: Korningen,
  raden: Revisionsraden,
  sistaTiden: number,
): Promise<Posterna> => {
  const senast = Math.min(nuMs(molnet) + POSTERNAS_GRANS_MS, sistaTiden);
  const kropp = {
    resourceNames: [`projects/${molnet.projekt}`],
    filter: [
      'resource.type = "cloud_run_job"',
      `jsonPayload.korning = "${namn}"`,
      `(jsonPayload.logg = "drift" OR jsonPayload.filId = "${raden.filId}")`,
    ].join(" AND "),
    // Nyast först: Cloud Logging hittar annars nya poster långsamt.
    orderBy: "timestamp desc",
    pageSize: POSTERNAS_ANTAL,
  };
  let funna: Posterna = { driftposter: false, revisionsrad: false };
  await fragaTills(molnet, senast, async () => {
    const { entries = [] } = (await anropa(molnet, {
      steg: "läsa posterna",
      tjanst: "Cloud Logging",
      adress: CLOUD_LOGGING,
      kropp,
      senast,
    })) as { readonly entries?: readonly { readonly jsonPayload?: Post }[] };
    funna = bedom(
      entries.map(({ jsonPayload = {} }) => jsonPayload),
      raden,
    );
    return funna.driftposter && funna.revisionsrad ? true : undefined;
  });
  return funna;
};
