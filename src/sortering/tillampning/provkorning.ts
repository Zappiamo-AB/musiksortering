// Provkörningen (FR-022, R19 punkt 3 i specs/002-sortering): genomgången och besluten för filerna
// i Osorterat, utan att något ändras i Drive. Den får bara porten som läser, och frågar inte efter
// andra körningar (R15 punkt 4).
import { behandla, type Behandlingsportar } from "./behandlingen.ts";
import type { Slutkod } from "./portar.ts";
import { paborjadRad } from "./revisionsrad.ts";

/**
 * Kör en provkörning och svarar med jobbets slutkod. Med `hogst` visar den samma filer som en
 * begränsad körning med samma antal tar (FR-022a). Kastar inget.
 */
export const provkor = (portarna: Behandlingsportar, hogst?: number): Promise<Slutkod> =>
  behandla(portarna, {
    hogst,
    arUpptagen: () => Promise.resolve(false),
    forbered: (_genomgangen, mapparna) =>
      Promise.resolve((avgjord) => {
        const raden = paborjadRad(avgjord, mapparna);
        if (raden !== null) {
          portarna.revisionslogg.rad(raden);
        }
        return Promise.resolve(avgjord.beslut);
      }),
  });
