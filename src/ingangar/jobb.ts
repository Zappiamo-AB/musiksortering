// Kompositionsroten för jobbet i Cloud Run: node src/ingangar/jobb.ts [--prov]
// (specs/002-sortering/contracts/jobbet.md). Bara en provkörning läser Drive. Utan --prov kräver
// jobbet att SORTERING är pa och skriver än så länge bara driftposterna.
import { setTimeout } from "node:timers/promises";
import { parseArgs } from "node:util";

import { skapaDriveklient, skapaDriveLasbar } from "../sortering/adaptrar/drive.ts";
import { systemklockan } from "../sortering/adaptrar/klocka.ts";
import { skapaKonfigurationslasare } from "../sortering/adaptrar/konfiguration.ts";
import { skapaDriftlogg, skapaRevisionslogg, type Loggmiljo } from "../sortering/adaptrar/logg.ts";
import { skapaTagglasare } from "../sortering/adaptrar/taggar.ts";
import type { Driftlogg, DriveLasbar, Klocka, Slutkod } from "../sortering/tillampning/portar.ts";
import { provkor } from "../sortering/tillampning/provkorning.ts";

export interface Jobbet {
  readonly argument: readonly string[];
  readonly miljo: Readonly<Record<string, string | undefined>>;
  readonly klocka: Klocka;
  /** Skriver på standard ut. */
  readonly skriv: (text: string) => void;
  readonly skapaDrive: (enhet: string, driftlogg: Driftlogg) => DriveLasbar;
}

const provkorJobbet = async (
  { miljo, klocka, skapaDrive }: Jobbet,
  loggmiljon: Loggmiljo,
  driftlogg: Driftlogg,
): Promise<Slutkod> => {
  const enhet = miljo["DELAD_ENHET"] ?? "";
  if (enhet === "") {
    driftlogg.fel({ fel: "miljövariabeln DELAD_ENHET saknas eller är tom" });
    return 1;
  }
  const drive = skapaDrive(enhet, driftlogg);
  return provkor({
    enhet,
    drive,
    klocka,
    konfiguration: skapaKonfigurationslasare(),
    tagglasare: skapaTagglasare({
      lasIntervall: (id, start, slut) => drive.lasIntervall(id, start, slut),
    }),
    revisionslogg: skapaRevisionslogg(loggmiljon),
    driftlogg,
  });
};

/**
 * En körning utan --prov. Spärren (R15 punkt 10) stoppar den före allt annat när sorteringen inte är
 * påslagen i miljön. Bara det exakta värdet pa släpper fram den.
 */
const sortera = ({ miljo }: Jobbet, driftlogg: Driftlogg): Slutkod => {
  if (miljo["SORTERING"] !== "pa") {
    driftlogg.fel({ fel: "sorteringen är avstängd i miljön, miljövariabeln SORTERING är inte pa" });
    return 1;
  }
  return 0;
};

/**
 * Kör jobbet och svarar med slutkoden. Ett okänt argument ger ett fel före den första posten, så
 * att ett felskrivet --prov inte blir en vanlig körning.
 */
export const korJobbet = async (jobbet: Jobbet): Promise<Slutkod> => {
  const { argument, miljo, klocka, skriv } = jobbet;
  const { values: argumenten } = parseArgs({
    args: [...argument],
    options: { prov: { type: "boolean", default: false } },
  });
  const loggmiljon: Loggmiljo = {
    korning: miljo["CLOUD_RUN_EXECUTION"] ?? "lokal",
    prov: argumenten.prov,
    nu: () => klocka.nu(),
    skriv,
  };
  const driftlogg = skapaDriftlogg(loggmiljon);

  driftlogg.start();
  const slutkod = argumenten.prov
    ? await provkorJobbet(jobbet, loggmiljon, driftlogg)
    : sortera(jobbet, driftlogg);
  driftlogg.slut(slutkod);
  return slutkod;
};

if (import.meta.main) {
  process.exitCode = await korJobbet({
    argument: process.argv.slice(2),
    miljo: process.env,
    klocka: systemklockan,
    skriv: (text) => {
      process.stdout.write(text);
    },
    skapaDrive: (enhet, driftlogg) =>
      skapaDriveLasbar({
        enhet,
        klient: skapaDriveklient(),
        vanta: (millisekunder) => setTimeout(millisekunder),
        driftlogg,
      }),
  });
}
