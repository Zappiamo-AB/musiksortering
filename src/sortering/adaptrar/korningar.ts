// Jobbets pågående körningar, ur Cloud Run Admin API v2 (R15 punkt 4 i specs/002-sortering).
import { auth } from "@googleapis/drive";

import { Korningsfel, type Korningar } from "../tillampning/portar.ts";

type Molnklient = Pick<InstanceType<typeof auth.OAuth2>, "request">;

export interface Korningsmiljo {
  readonly projekt: string;
  readonly region: string;
  readonly jobb: string;
  /** Namnet på den egna körningen, som i `CLOUD_RUN_EXECUTION`. */
  readonly korning: string;
  readonly klient: Molnklient;
}

/** Det som läses ur en sida av svaret. En tom lista utelämnas. */
interface Sidan {
  readonly executions?: readonly {
    /** Hela sökvägen, där sista delen är körningens namn. */
    readonly name?: string;
    /** Finns bara när körningen är klar. */
    readonly completionTime?: string;
  }[];
  readonly nextPageToken?: string;
}

const MOLNRATTEN = "https://www.googleapis.com/auth/cloud-platform";

/** Utan en gräns väntar en fråga som aldrig får svar. */
const FRAGANS_INSTALLNINGAR = { method: "GET", retry: false, timeout: 30_000 } as const;

/** Jobbets eget konto, ur metadataservern i Cloud Run och utan nyckel (R14 i 001). */
export const skapaKorningsklient = () => new auth.Compute({ scopes: [MOLNRATTEN] });

/** Felet utan klientens text, som har adressen med projektets id. */
const felFor = (felet: unknown): Korningsfel => {
  const status = (felet as { readonly response?: { readonly status?: number } }).response?.status;
  const svaret = status === undefined ? "gav inget svar" : `svarade med HTTP ${status.toString()}`;
  return new Korningsfel(`Cloud Run ${svaret} på frågan om pågående körningar`);
};

export const skapaKorningar = (miljon: Korningsmiljo): Korningar => {
  const { projekt, region, jobb, korning, klient } = miljon;
  const adressen = `https://run.googleapis.com/v2/projects/${projekt}/locations/${region}/jobs/${jobb}/executions`;

  const lasSidan = async (sidan: string | undefined): Promise<Sidan> => {
    try {
      const { data } = await klient.request<Sidan>({
        ...FRAGANS_INSTALLNINGAR,
        url: adressen,
        params: sidan === undefined ? {} : { pageToken: sidan },
      });
      return data;
    } catch (felet) {
      throw felFor(felet);
    }
  };

  const harAnnanPagaende = ({ executions = [] }: Sidan): boolean =>
    executions.some(
      ({ name, completionTime }) =>
        completionTime === undefined && name?.split("/").at(-1) !== korning,
    );

  return {
    annanPagar: async () => {
      let sidan: string | undefined;
      do {
        const svaret = await lasSidan(sidan);
        if (harAnnanPagaende(svaret)) {
          return true;
        }
        sidan = svaret.nextPageToken;
      } while (sidan !== undefined);
      return false;
    },
  };
};
