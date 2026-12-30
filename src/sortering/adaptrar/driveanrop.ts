// Anropen till Google Drive och deras omförsök (R16 punkt 6 i specs/002-sortering).
import { Drivefel, type Driftlogg } from "../tillampning/portar.ts";

export interface Anropsmiljo {
  /** Väntar före ett omförsök. Kastar ett fel bara när signalen avbryter väntan. */
  readonly vanta: (millisekunder: number, signal?: AbortSignal) => Promise<void>;
  readonly driftlogg: Pick<Driftlogg, "omforsok">;
}

/**
 * Gör anropet, och gör om det enligt R16 punkt 6. Kastar bara Drivefel. Signalen avbryter både
 * väntan och omförsöken. Ett Drivefel som `gor` kastar är avgjort och görs inte om.
 */
export type Anropa = <Svaret>(
  anrop: string,
  gor: () => Promise<Svaret>,
  signal?: AbortSignal,
) => Promise<Svaret>;

const FLEST_OMFORSOK = 6;
const FORSTA_VANTAN_MS = 1_000;
const STORSTA_SLUMPEN_MS = 1_000;

const KVOTSKALEN: readonly string[] = ["rateLimitExceeded", "userRateLimitExceeded"];

/** Det som läses ur klientens fel. Alla delar kan saknas. */
interface Klientfelet {
  readonly response?: {
    readonly status?: number;
    readonly data?: { readonly error?: { readonly errors?: readonly { reason?: unknown }[] } };
  };
}

/** Statusen i klientens fel, eller undefined när inget svar kom. */
export const statusenI = (felet: unknown): number | undefined =>
  (felet as Klientfelet).response?.status;

/** Om Drive angav något av skälen, till exempel `fileIdInUse`. */
export const harSkal = (felet: unknown, skalen: readonly string[]): boolean => {
  const drives = (felet as Klientfelet).response?.data?.error?.errors ?? [];
  return drives.some(({ reason }) => skalen.includes(String(reason)));
};

/** Om svaret uteblev eller var 5xx. Drive kan då ha gjort ändringen som anropet bad om. */
export const arOvisst = (felet: unknown): boolean => {
  const status = statusenI(felet);
  return status === undefined || status >= 500;
};

/** Om felet kan gå över av sig självt. Andra skäl till ett 403 än kvoten gör inte det. */
const arTillfalligt = (felet: unknown): boolean => {
  if (felet instanceof Drivefel) {
    // Avgjort i anropet, till exempel av en läsning som redan har gjorts om.
    return false;
  }
  const status = statusenI(felet);
  return arOvisst(felet) || status === 429 || (status === 403 && harSkal(felet, KVOTSKALEN));
};

/** Om anropet ska göras om: felet är tillfälligt, omförsök finns kvar och anropet är inte avbrutet. */
const gorsOm = (felet: unknown, forsok: number, signal: AbortSignal | undefined): boolean =>
  signal?.aborted !== true && forsok <= FLEST_OMFORSOK && arTillfalligt(felet);

/** Väntan före omförsöket: 1, 2, 4, 8, 16 och 32 sekunder, plus upp till en sekund slump. */
const vantanFore = (forsok: number): number =>
  FORSTA_VANTAN_MS * 2 ** (forsok - 1) + Math.random() * STORSTA_SLUMPEN_MS;

/** Klientens fel har adressen med id och svarets text, så det följer inte med. */
const somDrivefel = (anrop: string, felet: unknown): Drivefel =>
  felet instanceof Drivefel ? felet : new Drivefel({ anrop, status: statusenI(felet) });

export const skapaAnropa =
  ({ vanta, driftlogg }: Anropsmiljo): Anropa =>
  async (anrop, gor, signal) => {
    for (let forsok = 1; ; forsok += 1) {
      try {
        signal?.throwIfAborted();
        return await gor();
      } catch (felet) {
        if (!gorsOm(felet, forsok, signal)) {
          throw somDrivefel(anrop, felet);
        }
        driftlogg.omforsok({ anrop, status: statusenI(felet), forsok });
        // En avbruten väntan blir ett Drivefel i nästa varv, som ser signalen.
        await vanta(vantanFore(forsok), signal).catch(() => undefined);
      }
    }
  };
