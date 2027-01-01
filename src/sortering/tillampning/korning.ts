// Körningen som flyttar filer (R15 punkt 3–5, R16 punkt 1, 2 och 5 och R20 punkt 5 i
// specs/002-sortering): varje fil läses igen precis före flytten och kontrolleras efter den, med en
// revisionsrad före och en efter.
import type { Beslut } from "../doman/beslut.ts";
import type { Installningar } from "../doman/konfiguration.ts";
import type { Musikfil } from "../doman/musikfil.ts";
import { nyckeln } from "../doman/sorteringsplats.ts";
import type { Genomfor } from "./avgorandet.ts";
import { behandla, type Behandlingsportar } from "./behandlingen.ts";
import type { Genomgang } from "./genomgang.ts";
import { skapaMappuppslag } from "./mapparna.ts";
import { Korningsfel, type Drive, type Flytt, type Korningar, type Slutkod } from "./portar.ts";
import { paborjadRad } from "./revisionsrad.ts";

export interface Korningsportar extends Behandlingsportar {
  readonly drive: Drive;
  readonly korningar: Korningar;
}

/** Om filen ligger där den låg i genomgången, med samma namn och innehåll. */
const arOforandrad = (fil: Musikfil, nu: Musikfil): boolean =>
  nu.foralder === fil.foralder && nu.namn === fil.namn && nu.md5 === fil.md5;

/** Kastar ett Korningsfel när filen inte blev som flytten bad om (FR-005 och FR-005a). */
const kontrolleraFlytten = (flytten: Flytt, fore: Musikfil, efter: Musikfil): void => {
  const avvikelserna = [
    { vad: "mappen", stammer: efter.foralder === flytten.till },
    { vad: "namnet", stammer: efter.namn === flytten.namn },
    { vad: "MD5", stammer: efter.md5 === fore.md5 },
    { vad: "ändringsdatumet", stammer: efter.andrad.getTime() === fore.andrad.getTime() },
  ].filter(({ stammer }) => !stammer);
  if (avvikelserna.length > 0) {
    const vad = avvikelserna.map((en) => en.vad).join(", ");
    throw new Korningsfel(`kontrollen efter flytten stämde inte: ${vad}`);
  }
};

/** Platsens text för märkningen. Bara en fil som läggs i Sorterat märks (R16 punkt 4). */
const markningenFor = (beslut: Beslut): Pick<Flytt, "plats"> =>
  beslut.typ === "flytta" ? { plats: nyckeln(beslut.plats) } : {};

const forberedFlyttarna = async (
  { enhet, drive, revisionslogg }: Korningsportar,
  genomgangen: Genomgang,
  mapparna: Installningar["mappar"],
): Promise<Genomfor> => {
  const mappensId = skapaMappuppslag({ enhet, drive }, genomgangen);
  await mappensId(mapparna.manuell);
  await mappensId(mapparna.dubbletter);

  return async (avgjord) => {
    const { fil, beslut } = avgjord;
    const raden = paborjadRad(avgjord, mapparna);
    if (raden === null) {
      return beslut;
    }
    // Mappen först, så att inget annat anrop ligger mellan läsningen och flytten.
    const till = await mappensId(raden.mappEfter, raden.nyGenre !== undefined);
    const fore = await drive.lasFil(fil.id);
    if (fore === null || !arOforandrad(fil, fore)) {
      return { typ: "vanta" };
    }
    const flytten: Flytt = {
      id: fil.id,
      fran: fil.foralder,
      till,
      namn: raden.namnEfter,
      andrad: fore.andrad,
      ...markningenFor(beslut),
    };
    revisionslogg.rad(raden);
    kontrolleraFlytten(flytten, fore, await drive.flytta(flytten));
    revisionslogg.rad({ ...raden, status: "klar" });
    return beslut;
  };
};

/**
 * Kör sorteringen och svarar med jobbets slutkod. Med `hogst` är körningen begränsad och slutar när
 * så många låtar har lagts i Sorterat (FR-022a). Kastar inget.
 */
export const sortera = (portarna: Korningsportar, hogst?: number): Promise<Slutkod> =>
  behandla(portarna, {
    hogst,
    arUpptagen: () => portarna.korningar.annanPagar(),
    forbered: (genomgangen, mapparna) => forberedFlyttarna(portarna, genomgangen, mapparna),
  });
