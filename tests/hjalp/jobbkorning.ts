// Jobbet genom ingången, i samma process och med fabrikerna för Drive och Cloud Run utbytta, för
// acceptanstesterna i tests/e2e/sortering/. Genrelistan är påhittad, så att ägaren kan ändra
// config/sortering/genrer.json utan att testerna ändras (R20 punkt 3 i specs/002-sortering).
import { korJobbet, type Jobbet } from "../../src/ingangar/jobb.ts";
import type { Drive, Konfigurationslasare } from "../../src/sortering/tillampning/portar.ts";
import { posterna } from "./driftposter.ts";
import { ENHETEN, type DriveIMinnet } from "./driveIMinnet.ts";
import { JOBBET } from "./falskCloudRun.ts";
import { INSTALLNINGAR, NU } from "./sortering.ts";

/** Miljövariablerna i contracts/konfiguration.md, i en miljö där sorteringen är påslagen. */
export const MILJON = {
  SORTERING: "pa",
  DELAD_ENHET: ENHETEN,
  GCP_PROJEKT: JOBBET.projekt,
  GCP_REGION: JOBBET.region,
  CLOUD_RUN_JOB: JOBBET.jobb,
  CLOUD_RUN_EXECUTION: JOBBET.korning,
};

/** Genrerna i specens scenarier. Dance är en genre och den yttre mappen för Dance/Techno (us2_s8).
 * Radio/Hip-hop har ingen regel för "3 RADIO HIP HOP" (us2_s14). */
const GENRELISTAN = {
  genrer: ["House", "Disco", "Pop", "Rock", "Dance", "Dance/Techno", "Radio/Punk", "Radio/Hip-hop"],
  regler: [{ tagg: "Nu Disco", genre: "Disco" }],
};

/** Konfigurationen som ingången får i testerna. */
export const KONFIGURATIONEN: Konfigurationslasare = {
  las: () => Promise.resolve({ genrer: GENRELISTAN, installningar: INSTALLNINGAR }),
};

export interface Jobbkorningen {
  readonly skapaDrive: (...argumenten: Parameters<Jobbet["skapaFlyttandeDrive"]>) => Drive;
  readonly argument?: readonly string[];
  readonly miljo?: Jobbet["miljo"];
  readonly nu?: Date;
  /** Ersätter `nu`, till exempel med en `StalldKlocka`. */
  readonly klocka?: Jobbet["klocka"];
  /** Om en annan körning pågår i Cloud Run. */
  readonly annanPagar?: boolean;
}

const medLoggen = (alla: readonly unknown[], logg: string): unknown[] =>
  alla.filter((post) => (post as { readonly logg: string }).logg === logg);

/** Kör jobbet och svarar med slutkoden, posterna och det som ingången skapade. */
export const korIngangen = async ({
  skapaDrive,
  argument = [],
  miljo = MILJON,
  nu = NU,
  klocka = { nu: () => nu },
  annanPagar = false,
}: Jobbkorningen) => {
  const skrivet: string[] = [];
  /** Enheterna som en klient med läsrätt, och en med rätten att ändra, skapades för. */
  const skapat = {
    lasbara: [] as string[],
    flyttande: [] as string[],
    korningar: [] as object[],
  };
  const slutkod = await korJobbet({
    argument,
    miljo,
    klocka,
    konfiguration: KONFIGURATIONEN,
    skriv: (text) => {
      skrivet.push(text);
    },
    skapaDrive: (enhet, driftlogg) => {
      skapat.lasbara.push(enhet);
      return skapaDrive(enhet, driftlogg);
    },
    skapaFlyttandeDrive: (enhet, driftlogg) => {
      skapat.flyttande.push(enhet);
      return skapaDrive(enhet, driftlogg);
    },
    skapaKorningar: (jobbet) => {
      skapat.korningar.push(jobbet);
      return { annanPagar: () => Promise.resolve(annanPagar) };
    },
  });
  const alla = posterna(skrivet.join(""));
  return {
    slutkod,
    skapat,
    posterna: alla,
    revisionsrader: medLoggen(alla, "revision"),
    sammanstallningar: medLoggen(alla, "sammanstallning"),
  };
};

/** En vanlig körning mot en Drive i minnet. */
export const korMotMinnet = (drive: DriveIMinnet, nu: Date = NU) =>
  korIngangen({ skapaDrive: () => drive, nu });
