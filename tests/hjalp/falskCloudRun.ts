// Cloud Run Admin API v2 utan nät, för testerna av adaptern för pågående körningar (R15 punkt 4 i
// specs/002-sortering). Den riktiga klienten för inloggningen används, med ett falskt `fetch`.
import { auth } from "@googleapis/drive";

/** Jobbet och den egna körningen, som i miljövariablerna. */
export const JOBBET = {
  projekt: "pahittat-projekt",
  region: "europe-north2",
  jobb: "sortering",
  korning: "sortering-abc12",
};

/** En text i felsvaren som aldrig får synas i ett fel. */
export const MOLNETS_TEXT = "pahittad svarstext";

const VAGEN = "projects/pahittat-projekt/locations/europe-north2/jobs/sortering/executions";
const ADRESSEN = `https://run.googleapis.com/v2/${VAGEN}`;
const TOKEN = "pahittad-molntoken";

/** En körning av jobbet. En klar körning har `completionTime` i svaret. */
export interface EnKorning {
  readonly namn: string;
  readonly klar: boolean;
}

type Sidorna = readonly (readonly EnKorning[])[];

const execution = ({ namn, klar }: EnKorning): object => ({
  name: `${VAGEN}/${namn}`,
  createTime: "2027-01-10T08:00:00Z",
  ...(klar ? { completionTime: "2027-01-10T08:01:00Z", succeededCount: 1 } : { runningCount: 1 }),
});

export const molnsvar = (status: number) => (): Response =>
  Response.json({ error: { code: status, message: `${MOLNETS_TEXT} ${VAGEN}` } }, { status });

export const ingetMolnsvar = (): never => {
  throw new TypeError(`fetch failed ${MOLNETS_TEXT} ${VAGEN}`);
};

export class FalskCloudRun {
  /** Metoden för varje fråga, i ordning. */
  readonly metoderna: string[] = [];
  readonly #sidorna: Sidorna;
  readonly #storning: (() => Response) | undefined;

  /** Svarar med en sida i taget, eller alltid med störningen. */
  constructor(sidorna: Sidorna, storning?: () => Response) {
    this.#sidorna = sidorna;
    this.#storning = storning;
  }

  klient() {
    const klienten = new auth.OAuth2({
      transporterOptions: {
        fetchImplementation: async (adress, installningar) => {
          await Promise.resolve();
          return this.#svara(new Request(adress, installningar));
        },
      },
    });
    klienten.setCredentials({ access_token: TOKEN });
    return klienten;
  }

  #svara(fragan: Request): Response {
    this.metoderna.push(fragan.method);
    if (fragan.headers.get("authorization") !== `Bearer ${TOKEN}`) {
      return molnsvar(401)();
    }
    const adress = new URL(fragan.url);
    return `${adress.origin}${adress.pathname}` === ADRESSEN
      ? (this.#storning?.() ?? this.#sidan(Number(adress.searchParams.get("pageToken") ?? 0)))
      : molnsvar(404)();
  }

  /** Som i Googles API:er utelämnas en tom lista, och `nextPageToken` på den sista sidan. */
  #sidan(nummer: number): Response {
    const korningarna = (this.#sidorna[nummer] ?? []).map(execution);
    return Response.json({
      ...(korningarna.length === 0 ? {} : { executions: korningarna }),
      ...(nummer + 1 < this.#sidorna.length ? { nextPageToken: String(nummer + 1) } : {}),
    });
  }
}
