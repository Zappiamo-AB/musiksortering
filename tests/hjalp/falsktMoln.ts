// En falsk Cloud Run och en falsk Cloud Logging i minnet för röktestets steg, utan nät, och en
// klocka som bara går när röktestet väntar eller ett anrop tar tid. De svarar som Cloud Run Admin
// API v2 och Cloud Logging API v2 (underlaget i specs/002-sortering/research/R24): 401 utan rätt
// token, 404 för något annat än jobbet `sortering` i projektet och bara de poster som filtret väljer.
// En annan körning av jobbet är redan klar och har sina driftposter i loggen. Varje start ger en ny
// körning med egna poster. Ett anrop vars tidsgräns har gått ut får inget svar.
import type { Hamta, Klockan } from "./anrop.ts";
import { SVARSTEXT } from "./falskDrive.ts";

export const MOLN_TOKEN = "pahittad-molntoken";
export const PROJEKT = "pahittat-projekt";
export const TESTETS_START = "2027-01-10T08:00:00.000Z";

const JOBBET = `projects/${PROJEKT}/locations/europe-north2/jobs/sortering`;
const KORNINGEN = "sortering-pahittad-korning-";
const ANNAN_KORNING = "sortering-pahittad-annan";
const CLOUD_RUN = "https://run.googleapis.com/v2/";
const CLOUD_LOGGING = "https://logging.googleapis.com/v2/entries:list";
const VILLKORET = /^(\S+?)\s*(>=|=)\s*"([^"]*)"$/;

export type Molnatgard = "starta" | "läs körningen" | "läs loggen";

/** Egna fält i en driftpost (specs/002-sortering/contracts/revisionslogg.md). */
export type Handelsen =
  { readonly handelse: "start" } | { readonly handelse: "slut"; readonly slutkod: number };

export const START: Handelsen = { handelse: "start" };
export const SLUT: Handelsen = { handelse: "slut", slutkod: 0 };

/** Klockan står stilla tills röktestet väntar eller ett anrop tar tid. */
export class FalskKlocka implements Klockan {
  #gangen = 0;
  readonly #granser = new WeakMap<AbortSignal, number>();

  readonly nu = (): Date => new Date(Date.parse(TESTETS_START) + this.#gangen);

  readonly vanta = (ms: number): Promise<void> => {
    this.#gangen += ms;
    return Promise.resolve();
  };

  readonly grans = (ms: number): AbortSignal => {
    const { signal } = new AbortController();
    this.#granser.set(signal, this.#gangen + ms);
    return signal;
  };

  /** Millisekunder sedan testets start. */
  gangen(): number {
    return this.#gangen;
  }

  /** Millisekunder tills anropet avbryts. Utan en gräns från klockan avbryts det aldrig. */
  kvar(signal: AbortSignal | null | undefined): number {
    const gransen = signal ? this.#granser.get(signal) : undefined;
    return (gransen ?? Number.POSITIVE_INFINITY) - this.#gangen;
  }

  /** Ett anrop utan svar: klockan går till anropets gräns, och sedan avbryts anropet. */
  hang(signal: AbortSignal | null | undefined): never {
    const gransen = signal ? this.#granser.get(signal) : undefined;
    if (gransen === undefined) {
      throw new Error("anropet saknar tidsgräns");
    }
    this.#gangen = gransen;
    throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
  }
}

/** Samma svar, men varje anrop tar så här lång tid och avbryts vid sin tidsgräns. */
export const langsam =
  (klocka: FalskKlocka, ms: number, hamta: Hamta): Hamta =>
  async (adress, installningar) => {
    if (klocka.kvar(installningar.signal) < ms) {
      return klocka.hang(installningar.signal);
    }
    await klocka.vanta(ms);
    return hamta(adress, installningar);
  };

/** Ett fel från Google. Texten har id och adress, som röktestet aldrig får visa. */
export const molnfel =
  (status: number) =>
  (adress: string): Response =>
    Response.json({ error: { message: `${SVARSTEXT} ${PROJEKT} ${adress}` } }, { status });

interface Loggpost {
  readonly timestamp: string;
  readonly korning: string;
  readonly handelsen: object;
}

interface Korningen {
  readonly namn: string;
  /** Millisekunder sedan testets start. */
  readonly startad: number;
  readonly revisionsrader: readonly object[];
}

const loggpost = ({ timestamp, korning, handelsen }: Loggpost): object => ({
  logName: `projects/${PROJEKT}/logs/run.googleapis.com%2Fstdout`,
  resource: {
    type: "cloud_run_job",
    labels: { job_name: "sortering", location: "europe-north2", project_id: PROJEKT },
  },
  labels: { "run.googleapis.com/execution_name": korning },
  severity: "INFO",
  timestamp,
  jsonPayload: { logg: "drift", tid: timestamp, korning, prov: false, ...handelsen },
});

/** Fälten i en loggpost med namnen som filtret använder, till exempel `jsonPayload.logg`. */
const falten = (varde: object, borjan = ""): Map<string, string> =>
  new Map(
    Object.entries(varde).flatMap(([namn, del]: [string, unknown]) => {
      const nyckel = `${borjan}${/^\w+$/.test(namn) ? namn : JSON.stringify(namn)}`;
      return typeof del === "object" && del !== null
        ? [...falten(del, `${nyckel}.`)]
        : [[nyckel, String(del)] as const];
    }),
  );

const uppfyller = (posten: object, villkoret: string): boolean => {
  const [, namn = "", jamforelsen, varde = ""] = VILLKORET.exec(villkoret.trim()) ?? [];
  const faktiskt = falten(posten).get(namn);
  if (faktiskt === undefined) {
    return false;
  }
  return jamforelsen === ">=" ? Date.parse(faktiskt) >= Date.parse(varde) : faktiskt === varde;
};

/** Ett villkor, eller flera inom parentes med OR emellan. */
const uppfyllerNagot = (posten: object, villkoren: string): boolean =>
  villkoren
    .trim()
    .replace(/^\((.*)\)$/, "$1")
    .split(/\s+OR\s+/)
    .some((villkoret) => uppfyller(posten, villkoret));

export class FalsktMoln {
  readonly klocka = new FalskKlocka();
  /** Åtgärderna i ordning. */
  readonly anropen: Molnatgard[] = [];
  /** Åtgärder som svarar med ett fel, eller kastar, i stället för att utföras. */
  readonly storningar = new Map<Molnatgard, (adress: string) => Response>();
  /** Åtgärder som aldrig svarar. */
  readonly hanger = new Set<Molnatgard>();
  /** Hur länge körningen pågår, och hur länge posterna dröjer efter den, i millisekunder. */
  korningenTar = 10_000;
  posternaDrojer = 3_000;
  lyckas = true;
  handelserna: readonly Handelsen[] = [START, SLUT];
  /** Körs när jobbet startas. */
  vidStart: () => void = () => undefined;
  /** Körningens arbete, med dess nummer från 1. Svarar med revisionsraderna som den skriver. */
  sortera: (nummer: number) => readonly object[] = () => [];
  readonly #korningarna: Korningen[] = [];

  readonly #utfor: Readonly<Record<Molnatgard, (fragan: Request) => Promise<Response>>> = {
    starta: () => Promise.resolve(this.#starta()),
    "läs körningen": ({ url }) => Promise.resolve(this.#lasKorningen(url)),
    "läs loggen": (fragan) => this.#lasLoggen(fragan),
  };

  readonly hamta: Hamta = async (adress, installningar) => {
    const fragan = new Request(adress, installningar);
    const atgard = this.#atgarden(fragan);
    if (fragan.headers.get("authorization") !== `Bearer ${MOLN_TOKEN}`) {
      return molnfel(401)(adress);
    }
    if (atgard === undefined) {
      return molnfel(404)(adress);
    }
    this.anropen.push(atgard);
    if (this.hanger.has(atgard) || this.klocka.kvar(installningar.signal) <= 0) {
      return this.klocka.hang(installningar.signal);
    }
    return this.storningar.get(atgard)?.(adress) ?? this.#utfor[atgard](fragan);
  };

  /** När varje körning startades, i millisekunder sedan testets start. */
  starterna(): number[] {
    return this.#korningarna.map(({ startad }) => startad);
  }

  #atgarden({ method, url }: Request): Molnatgard | undefined {
    const korningarna = [ANNAN_KORNING, ...this.#korningarna.map(({ namn }) => namn)];
    const atgarderna: Readonly<Record<string, Molnatgard>> = {
      [`POST ${CLOUD_RUN}${JOBBET}:run`]: "starta",
      ...Object.fromEntries(
        korningarna.map((namn) => [
          `GET ${CLOUD_RUN}${JOBBET}/executions/${namn}`,
          "läs körningen" as const,
        ]),
      ),
      [`POST ${CLOUD_LOGGING}`]: "läs loggen",
    };
    return atgarderna[`${method} ${url}`];
  }

  #starta(): Response {
    this.vidStart();
    const nummer = this.#korningarna.length + 1;
    const namn = `${KORNINGEN}${String(nummer)}`;
    this.#korningarna.push({
      namn,
      startad: this.klocka.gangen(),
      revisionsrader: this.sortera(nummer),
    });
    return Response.json({
      name: `projects/${PROJEKT}/locations/europe-north2/operations/pahittad-operation`,
      metadata: { name: `${JOBBET}/executions/${namn}`, taskCount: 1 },
    });
  }

  #lasKorningen(adress: string): Response {
    const name = adress.slice(CLOUD_RUN.length);
    const korningen = this.#korningarna.find(({ namn }) => name.endsWith(`/${namn}`));
    if (korningen === undefined) {
      return Response.json({
        name,
        taskCount: 1,
        completionTime: TESTETS_START,
        succeededCount: 1,
      });
    }
    const klar = this.klocka.gangen() - korningen.startad >= this.korningenTar;
    const utfallet = {
      completionTime: this.klocka.nu().toISOString(),
      ...(this.lyckas ? { succeededCount: 1 } : { failedCount: 1 }),
    };
    return Response.json({ name, taskCount: 1, ...(klar ? utfallet : { runningCount: 1 }) });
  }

  async #lasLoggen(fragan: Request): Promise<Response> {
    const { resourceNames, filter = "" } = (await fragan.json()) as {
      readonly resourceNames?: readonly string[];
      readonly filter?: string;
    };
    if (resourceNames?.join() !== `projects/${PROJEKT}`) {
      return molnfel(403)(fragan.url);
    }
    const villkoren = filter.split(/\s+AND\s+|\n/);
    const entries = this.#loggen().filter((posten) =>
      villkoren.every((villkoret) => uppfyllerNagot(posten, villkoret)),
    );
    return Response.json(entries.length === 0 ? {} : { entries });
  }

  #loggen(): object[] {
    const timestamp = this.klocka.nu().toISOString();
    const drojer = this.korningenTar + this.posternaDrojer;
    const korningarnas = this.#korningarna
      .filter(({ startad }) => this.klocka.gangen() - startad >= drojer)
      .flatMap(({ namn, revisionsrader }) =>
        [...this.handelserna, ...revisionsrader].map((handelsen) =>
          loggpost({ timestamp, korning: namn, handelsen }),
        ),
      );
    const annans = [START, SLUT].map((handelsen) =>
      loggpost({ timestamp, korning: ANNAN_KORNING, handelsen }),
    );
    return [...annans, ...korningarnas];
  }
}
