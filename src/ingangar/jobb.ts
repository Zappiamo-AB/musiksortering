// Kompositionsroten för jobbet i Cloud Run: node src/ingangar/jobb.ts [--prov]
// (specs/002-sortering/contracts/jobbet.md). Bara en körning utan --prov ändrar något i Drive, och den
// kräver att SORTERING är pa.
import { parseArgs } from "node:util";

import {
  skapaDrive as skapaDriveadaptern,
  skapaDriveklient,
  skapaDriveLasbar,
  skapaFlyttandeDriveklient,
} from "../sortering/adaptrar/drive.ts";
import { systemklockan, vanta } from "../sortering/adaptrar/klocka.ts";
import { skapaKonfigurationslasare } from "../sortering/adaptrar/konfiguration.ts";
import {
  skapaKorningar as skapaKorningsadaptern,
  skapaKorningsklient,
  type Korningsmiljo,
} from "../sortering/adaptrar/korningar.ts";
import { skapaDriftlogg, skapaRevisionslogg, type Loggmiljo } from "../sortering/adaptrar/logg.ts";
import { skapaTagglasare } from "../sortering/adaptrar/taggar.ts";
import {
  provkor,
  sortera,
  type Driftlogg,
  type Drive,
  type DriveLasbar,
  type Klocka,
  type Korningar,
  type Slutkod,
} from "../sortering/index.ts";

export interface Jobbet {
  readonly argument: readonly string[];
  readonly miljo: Readonly<Record<string, string | undefined>>;
  readonly klocka: Klocka;
  /** Skriver på standard ut. */
  readonly skriv: (text: string) => void;
  /** Med läsrätt, för en provkörning. */
  readonly skapaDrive: (enhet: string, driftlogg: Driftlogg) => DriveLasbar;
  /** Med rätten att ändra, för en körning som flyttar filer. */
  readonly skapaFlyttandeDrive: (enhet: string, driftlogg: Driftlogg) => Drive;
  readonly skapaKorningar: (jobbet: Omit<Korningsmiljo, "klient">) => Korningar;
}

interface Loggarna {
  readonly loggmiljon: Loggmiljo;
  readonly driftlogg: Driftlogg;
}

/** Variablernas värden, eller null med ett fel i loggen när någon saknas eller är tom. */
const kravda = <Namn extends string>(
  miljo: Jobbet["miljo"],
  namnen: readonly Namn[],
  driftlogg: Driftlogg,
): Readonly<Record<Namn, string>> | null => {
  const saknad = namnen.find((namn) => (miljo[namn] ?? "") === "");
  if (saknad !== undefined) {
    driftlogg.fel({ fel: `miljövariabeln ${saknad} saknas eller är tom` });
    return null;
  }
  return miljo as Readonly<Record<Namn, string>>;
};

/** Portarna som en körning och en provkörning delar. */
const portarnaMed = <EnDrive extends DriveLasbar>(
  { enhet, drive }: { readonly enhet: string; readonly drive: EnDrive },
  { klocka }: Jobbet,
  { loggmiljon, driftlogg }: Loggarna,
) => ({
  enhet,
  drive,
  klocka,
  konfiguration: skapaKonfigurationslasare(),
  tagglasare: skapaTagglasare({
    lasIntervall: (id, start, slut, signal) => drive.lasIntervall(id, start, slut, signal),
  }),
  revisionslogg: skapaRevisionslogg(loggmiljon),
  driftlogg,
});

const provkorJobbet = async (jobbet: Jobbet, loggarna: Loggarna): Promise<Slutkod> => {
  const { driftlogg } = loggarna;
  const variablerna = kravda(jobbet.miljo, ["DELAD_ENHET"], driftlogg);
  if (variablerna === null) {
    return 1;
  }
  const enhet = variablerna.DELAD_ENHET;
  const drive = jobbet.skapaDrive(enhet, driftlogg);
  return provkor(portarnaMed({ enhet, drive }, jobbet, loggarna));
};

/**
 * En körning utan --prov. Spärren (R15 punkt 10) stoppar den före allt annat när sorteringen inte är
 * påslagen i miljön. Bara det exakta värdet pa släpper fram den.
 */
const sorteraJobbet = async (jobbet: Jobbet, loggarna: Loggarna): Promise<Slutkod> => {
  const { miljo } = jobbet;
  const { driftlogg } = loggarna;
  if (miljo["SORTERING"] !== "pa") {
    driftlogg.fel({ fel: "sorteringen är avstängd i miljön, miljövariabeln SORTERING är inte pa" });
    return 1;
  }
  const variablerna = kravda(
    miljo,
    ["DELAD_ENHET", "GCP_PROJEKT", "GCP_REGION", "CLOUD_RUN_JOB", "CLOUD_RUN_EXECUTION"],
    driftlogg,
  );
  if (variablerna === null) {
    return 1;
  }
  const enhet = variablerna.DELAD_ENHET;
  const drive = jobbet.skapaFlyttandeDrive(enhet, driftlogg);
  const korningar = jobbet.skapaKorningar({
    projekt: variablerna.GCP_PROJEKT,
    region: variablerna.GCP_REGION,
    jobb: variablerna.CLOUD_RUN_JOB,
    korning: variablerna.CLOUD_RUN_EXECUTION,
  });
  return sortera({ ...portarnaMed({ enhet, drive }, jobbet, loggarna), korningar });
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
  const korTypen = argumenten.prov ? provkorJobbet : sorteraJobbet;
  const slutkod = await korTypen(jobbet, { loggmiljon, driftlogg });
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
      skapaDriveLasbar({ enhet, klient: skapaDriveklient(), vanta, driftlogg }),
    skapaFlyttandeDrive: (enhet, driftlogg) =>
      skapaDriveadaptern({ enhet, klient: skapaFlyttandeDriveklient(), vanta, driftlogg }),
    skapaKorningar: (jobbet) => skapaKorningsadaptern({ ...jobbet, klient: skapaKorningsklient() }),
  });
}
