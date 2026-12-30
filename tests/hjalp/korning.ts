// En körning som flyttar filer, i tillämpningen med falska portar, för enhetstesterna i
// tests/unit/sortering/tillampning/. Förutsättningarna är desamma som för en provkörning.
import { sortera } from "../../src/sortering/tillampning/korning.ts";
import type { Korningar } from "../../src/sortering/tillampning/portar.ts";
import { portarnaMed, StalldKlocka, type Forutsattningar } from "./provkorning.ts";

/** Ingen annan körning pågår. */
const ENSAM: Korningar = { annanPagar: () => Promise.resolve(false) };

/** Kör sorteringen och svarar med slutkoden och det som skrevs i loggarna. */
export const korSorteringen = async (
  { korningar = ENSAM, ...resten }: Forutsattningar & { readonly korningar?: Korningar },
  klocka = new StalldKlocka(),
) => {
  const { portarna, skrivet } = portarnaMed(resten, klocka);
  return { slutkod: await sortera({ ...portarna, korningar }, resten.hogst), ...skrivet };
};
