// Det gemensamma för röktestets anrop till Drive, Cloud Run och Cloud Logging med fetch
// (specs/001-arbetssatt/research/R23, punkt 7).
//
// Loggen är publik. Ett fel visar därför bara steget och HTTP-statusen, aldrig ett id, adressen
// till anropet eller svarets text, och det bär inte med sig det ursprungliga felet.

export type Hamta = (adress: string, installningar: RequestInit) => Promise<Response>;

export interface Klockan {
  readonly nu: () => Date;
  readonly vanta: (ms: number) => Promise<void>;
  /** En signal som avbryter ett anrop efter så här lång tid. */
  readonly grans: (ms: number) => AbortSignal;
}

/** Högst så här länge väntar ett anrop, så att städningen hinner före testets tidsgräns. */
const ANROPETS_GRANS_MS = 15_000;

/** Anropets tidsgräns: 15 sekunder, men aldrig efter `senast`, i millisekunder sedan 1970. */
export const anropetsGrans = (
  klocka: Klockan,
  senast: number = Number.POSITIVE_INFINITY,
): AbortSignal => {
  const kvar = Math.max(0, senast - klocka.nu().getTime());
  return klocka.grans(Math.min(ANROPETS_GRANS_MS, kvar));
};

/** Vad anropet gäller, med ord som går att visa publikt. */
interface Anropet {
  readonly steg: string;
  readonly tjanst: string;
}

/** Ett fel som går att visa publikt: steget och orsaken, utan id, adress eller svarstext. */
export class Roktestfel extends Error {
  constructor(steg: string, orsak: string) {
    super(`Röktestet fallerade i steget "${steg}": ${orsak}`);
    this.name = "Roktestfel";
  }
}

/** Statusen och den lästa kroppen, eller undefined när svaret uteblev eller inte gick att läsa. */
const lasSvaret = async (
  svaret: Promise<Response>,
): Promise<{ readonly status: number; readonly kropp: unknown } | undefined> => {
  try {
    const svar = await svaret;
    return { status: svar.status, kropp: svar.ok ? await svar.json() : undefined };
  } catch {
    return undefined;
  }
};

/** Kroppen i ett lyckat svar. Allt annat blir ett Roktestfel. */
export const lasKroppen = async (
  { steg, tjanst }: Anropet,
  svaret: Promise<Response>,
): Promise<unknown> => {
  const svar = await lasSvaret(svaret);
  if (svar === undefined) {
    throw new Roktestfel(steg, `inget läsbart svar från ${tjanst}`);
  }
  if (svar.kropp === undefined) {
    throw new Roktestfel(steg, `HTTP ${String(svar.status)}`);
  }
  return svar.kropp;
};
