// Kompositionsroten för jobbet i Cloud Run: node src/ingangar/jobb.ts [--prov] [--hogst=<antal>]
// (specs/002-sortering/contracts/jobbet.md). Bara en körning utan --prov ändrar något i Drive, och den
// kräver att SORTERING är pa, eller begransad tillsammans med --hogst.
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
  type Konfigurationslasare,
  type Korningar,
  type Slutkod,
} from "../sortering/index.ts";

export interface Jobbet {
  readonly argument: readonly string[];
  readonly miljo: Readonly<Record<string, string | undefined>>;
  readonly klocka: Klocka;
  readonly konfiguration: Konfigurationslasare;
  /** Skriver på standard ut. */
  readonly skriv: (text: string) => void;
  /** Med läsrätt, för en provkörning. */
  readonly skapaDrive: (enhet: string, driftlogg: Driftlogg) => DriveLasbar;
  /** Med rätten att ändra, för en körning som flyttar filer. */
  readonly skapaFlyttandeDrive: (enhet: string, driftlogg: Driftlogg) => Drive;
  readonly skapaKorningar: (jobbet: Omit<Korningsmiljo, "klient">) => Korningar;
}

/** Det högsta antalet låtar i en begränsad körning (FR-022a). */
const STORSTA_ANTALET = 100;

interface Argumenten {
  readonly prov: boolean;
  /** Antalet låtar i en begränsad körning, annars undefined. */
  readonly hogst: number | undefined;
}

interface Loggarna {
  readonly loggmiljon: Loggmiljo;
  readonly driftlogg: Driftlogg;
}

/** Antalet i --hogst. Kastar ett fel när det inte är ett heltal från 1 till 100 med bara siffror. */
const antaletUr = (text: string): number => {
  const antal = /^\d+$/.test(text) ? Number(text) : 0;
  if (antal < 1 || antal > STORSTA_ANTALET) {
    throw new RangeError(`--hogst ska vara ett heltal från 1 till ${STORSTA_ANTALET.toString()}`);
  }
  return antal;
};

/** Jobbets argument. Kastar ett fel när ett argument är okänt eller antalet är ogiltigt. */
const tolkaArgumenten = (argument: readonly string[]): Argumenten => {
  const { values } = parseArgs({
    args: [...argument],
    options: { prov: { type: "boolean", default: false }, hogst: { type: "string" } },
  });
  return {
    prov: values.prov,
    hogst: values.hogst === undefined ? undefined : antaletUr(values.hogst),
  };
};

/**
 * Spärren (R15 punkt 10 och 11): felet som stoppar en körning utan --prov, eller null när den är
 * tillåten. Bara de exakta värdena pa och begransad släpper fram en körning, och begransad bara en
 * begränsad körning.
 */
const sparrensFel = (sortering: string | undefined, hogst: number | undefined): string | null => {
  if (sortering === "pa") {
    return null;
  }
  if (sortering === "begransad") {
    return hogst === undefined
      ? "sorteringen är begränsad i miljön, miljövariabeln SORTERING är begransad och kräver --hogst"
      : null;
  }
  return "sorteringen är avstängd i miljön, miljövariabeln SORTERING är inte pa eller begransad";
};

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
  { klocka, konfiguration }: Jobbet,
  { loggmiljon, driftlogg }: Loggarna,
) => ({
  enhet,
  drive,
  klocka,
  konfiguration,
  tagglasare: skapaTagglasare({
    lasIntervall: (id, start, slut, signal) => drive.lasIntervall(id, start, slut, signal),
  }),
  revisionslogg: skapaRevisionslogg(loggmiljon),
  driftlogg,
});

const provkorJobbet = async (
  jobbet: Jobbet,
  loggarna: Loggarna,
  hogst: number | undefined,
): Promise<Slutkod> => {
  const { driftlogg } = loggarna;
  const variablerna = kravda(jobbet.miljo, ["DELAD_ENHET"], driftlogg);
  if (variablerna === null) {
    return 1;
  }
  const enhet = variablerna.DELAD_ENHET;
  const drive = jobbet.skapaDrive(enhet, driftlogg);
  return provkor(portarnaMed({ enhet, drive }, jobbet, loggarna), hogst);
};

/**
 * En körning utan --prov. Spärren stoppar den före allt annat när den inte är tillåten i miljön.
 */
const sorteraJobbet = async (
  jobbet: Jobbet,
  loggarna: Loggarna,
  hogst: number | undefined,
): Promise<Slutkod> => {
  const { miljo } = jobbet;
  const { driftlogg } = loggarna;
  const fel = sparrensFel(miljo["SORTERING"], hogst);
  if (fel !== null) {
    driftlogg.fel({ fel });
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
  return sortera({ ...portarnaMed({ enhet, drive }, jobbet, loggarna), korningar }, hogst);
};

/**
 * Kör jobbet och svarar med slutkoden. Ett okänt argument eller ett ogiltigt antal
 * ger ett fel före den första posten, så att ett felskrivet argument inte blir en vanlig körning.
 */
export const korJobbet = async (jobbet: Jobbet): Promise<Slutkod> => {
  const { argument, miljo, klocka, skriv } = jobbet;
  const { prov, hogst } = tolkaArgumenten(argument);
  const loggmiljon: Loggmiljo = {
    korning: miljo["CLOUD_RUN_EXECUTION"] ?? "lokal",
    prov,
    nu: () => klocka.nu(),
    skriv,
  };
  const driftlogg = skapaDriftlogg(loggmiljon);

  driftlogg.start();
  const korTypen = prov ? provkorJobbet : sorteraJobbet;
  const slutkod = await korTypen(jobbet, { loggmiljon, driftlogg }, hogst);
  driftlogg.slut(slutkod);
  return slutkod;
};

if (import.meta.main) {
  process.exitCode = await korJobbet({
    argument: process.argv.slice(2),
    miljo: process.env,
    klocka: systemklockan,
    konfiguration: skapaKonfigurationslasare(),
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
