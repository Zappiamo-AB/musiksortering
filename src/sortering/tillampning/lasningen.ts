// Läsningen av taggarna i förväg, för flera filer samtidigt (R15 punkt 3 i specs/002-sortering).
// Ett anrop till Drive tar lika lång tid ensamt som tillsammans med andra. Den som använder
// läsningen får ändå filerna en i taget och i ordning, så att besluten kan fattas så.
import { behoverTaggar } from "../doman/beslut.ts";
import type { Installningar } from "../doman/konfiguration.ts";
import type { Taggar } from "../doman/taggar.ts";
import type { FilIMapp } from "./genomgang.ts";
import type { Klocka, Tagglasare } from "./portar.ts";

const HOGST_SAMTIDIGT = 16;

export interface LastFil {
  readonly fil: FilIMapp;
  /** Tiden när läsningen började. Den gäller också för beslutet (R15 punkt 3). */
  readonly nu: Date;
  /** Null när beslutet inte beror på taggarna, eller när filen inte gick att tolka. */
  readonly taggar: Taggar | null;
}

interface Lasportar {
  readonly klocka: Klocka;
  readonly tagglasare: Tagglasare;
}

interface Lasuppdrag {
  /** I ordningen de ska behandlas. */
  readonly filerna: readonly FilIMapp[];
  readonly installningar: Installningar;
  /** Tidsbudgetens slut, i millisekunder som `Date.getTime`. */
  readonly tidenSlut: number;
}

interface Lasvillkor {
  readonly installningar: Installningar;
  /** Avbryter läsningen. */
  readonly signal: AbortSignal;
}

/** Börjar läsa filens taggar, när beslutet beror på dem. */
const borjaLasa = (
  { klocka, tagglasare }: Lasportar,
  fil: FilIMapp,
  { installningar, signal }: Lasvillkor,
): Promise<LastFil> => {
  const nu = klocka.nu();
  const taggarna = behoverTaggar(fil, installningar, nu)
    ? tagglasare.las(fil, signal)
    : Promise.resolve(null);
  const lasningen = taggarna.then((taggar) => ({ fil, nu, taggar }));
  // Felet kastas när filens tur kommer. Kommer den aldrig får felet inte fälla processen.
  lasningen.catch(() => undefined);
  return lasningen;
};

/**
 * Filerna i ordning med sina taggar, tills de är slut eller tidsbudgeten är det. Högst 16 filer
 * är påbörjade samtidigt, räknat från den som står på tur. Ett fel från Drive kastas när filens tur
 * kommer. Läsningarna som pågår när körningen slutar avbryts, så att de inte håller jobbet igång.
 */
export async function* lasIForvag(
  portarna: Lasportar,
  { filerna, installningar, tidenSlut }: Lasuppdrag,
): AsyncGenerator<LastFil, void, undefined> {
  const avbrytaren = new AbortController();
  const villkoren = { installningar, signal: avbrytaren.signal };
  let antalPaborjade = 0;
  const paborjade: Promise<LastFil>[] = [];
  try {
    while (portarna.klocka.nu().getTime() < tidenSlut) {
      const nasta = filerna.slice(
        antalPaborjade,
        antalPaborjade + HOGST_SAMTIDIGT - paborjade.length,
      );
      paborjade.push(...nasta.map((fil) => borjaLasa(portarna, fil, villkoren)));
      antalPaborjade += nasta.length;
      const forsta = paborjade.shift();
      if (forsta === undefined) {
        return;
      }
      yield await forsta;
    }
  } finally {
    avbrytaren.abort();
  }
}
