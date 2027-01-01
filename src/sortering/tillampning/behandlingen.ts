// Det som en körning och en provkörning har gemensamt (R15 punkt 3 och 5 i specs/002-sortering):
// konfigurationen, genomgången, besluten för filerna i Osorterat, tidsbudgeten,
// sammanställningen och felen. Det som skiljer dem åt är vad som görs med ett beslut.
import {
  kontrolleraKonfigurationen,
  type Installningar,
  type Konfiguration,
} from "../doman/konfiguration.ts";
import { iOrdning } from "../doman/ordning.ts";
import { sammanstall } from "../doman/sammanstallning.ts";
import { avgorFilerna, type Framsteg, type Genomfor } from "./avgorandet.ts";
import { gaIgenom, type Genomgang } from "./genomgang.ts";
import { lasIForvag } from "./lasningen.ts";
import {
  Drivefel,
  Korningsfel,
  type Driftlogg,
  type DriveLasbar,
  type Felpost,
  type Klocka,
  type Konfigurationslasare,
  type Revisionslogg,
  type Slutkod,
  type Tagglasare,
} from "./portar.ts";
import { iSlumpordning } from "./slumpordningen.ts";

export interface Behandlingsportar {
  /** Den delade enhetens id, som också är id:t för dess rot. */
  readonly enhet: string;
  readonly drive: DriveLasbar;
  readonly klocka: Klocka;
  readonly konfiguration: Konfigurationslasare;
  readonly tagglasare: Tagglasare;
  readonly revisionslogg: Revisionslogg;
  readonly driftlogg: Pick<Driftlogg, "fel">;
}

/** Det som skiljer en körning från en provkörning, och en begränsad körning från en vanlig. */
export interface Behandlingssatt {
  /** Antalet låtar i Sorterat som en begränsad körning slutar vid (FR-022a), annars undefined. */
  readonly hogst: number | undefined;
  /** Om en annan körning pågår, så att den här inte ska göra något. */
  readonly arUpptagen: () => Promise<boolean>;
  /** Körs en gång, efter genomgången och före den första filen. */
  readonly forbered: (
    genomgangen: Genomgang,
    mapparna: Installningar["mappar"],
  ) => Promise<Genomfor>;
}

interface Villkoren {
  readonly start: Date;
  readonly konfiguration: Konfiguration;
}

const MS_PER_MINUT = 60_000;

/** Felet som det får stå i loggen. Texten i ett oväntat fel kan ha ett filnamn och skrivs inte. */
const felpostenFor = (felet: unknown): Felpost => {
  if (felet instanceof Drivefel) {
    return { fel: felet.message, anrop: felet.anrop, status: felet.status };
  }
  return { fel: felet instanceof Korningsfel ? felet.message : "ett oväntat fel" };
};

const lasKonfigurationen = async (lasaren: Konfigurationslasare): Promise<Konfiguration> => {
  const filerna = await lasaren.las().catch(() => {
    throw new Korningsfel("konfigurationen går inte att läsa");
  });
  const svaret = kontrolleraKonfigurationen(filerna);
  if (!svaret.giltig) {
    throw new Korningsfel(`konfigurationen underkändes: ${svaret.fel.join(", ")}`);
  }
  return svaret.konfiguration;
};

/** Går igenom enheten och avgör filerna, med läsningen av taggarna i förväg. */
const behandlaFilerna = async (
  portarna: Behandlingsportar,
  { hogst, forbered }: Behandlingssatt,
  { start, konfiguration }: Villkoren,
  framsteg: Framsteg,
): Promise<void> => {
  const { enhet, drive, klocka } = portarna;
  const { installningar } = konfiguration;

  const genomgangen = gaIgenom({ id: enhet, innehall: await drive.lista() }, installningar.mappar);
  framsteg.kvar = genomgangen.osorterat.length;
  const genomfor = await forbered(genomgangen, installningar.mappar);
  const ordna = hogst === undefined ? iOrdning : iSlumpordning;
  const tidsbudgeten = installningar.tidsbudgetMinuter * MS_PER_MINUT;
  const tidenSlut = start.getTime() + tidsbudgeten;
  const halvaTiden = start.getTime() + tidsbudgeten / 2;
  const lasningen = lasIForvag(portarna, {
    filerna: ordna(genomgangen.osorterat),
    installningar,
    tidenSlut,
  });
  await avgorFilerna(
    lasningen,
    {
      konfiguration,
      genomfor,
      hogst: hogst ?? Number.POSITIVE_INFINITY,
      tidenArSlut: () => klocka.nu().getTime() >= tidenSlut,
      halvaTidenHarGatt: () => klocka.nu().getTime() >= halvaTiden,
    },
    genomgangen,
    framsteg,
  );
};

/** Behandlar filerna i Osorterat och svarar med jobbets slutkod. Kastar inget. */
export const behandla = async (
  portarna: Behandlingsportar,
  sattet: Behandlingssatt,
): Promise<Slutkod> => {
  const { klocka, revisionslogg, driftlogg } = portarna;
  const start = klocka.nu();
  const framsteg: Framsteg = { avgjorda: [], kvar: 0 };

  let konfiguration: Konfiguration;
  try {
    konfiguration = await lasKonfigurationen(portarna.konfiguration);
  } catch (felet) {
    // Körningen har inte börjat, så det finns inget att sammanställa.
    driftlogg.fel(felpostenFor(felet));
    return 1;
  }

  let upptagen: boolean;
  try {
    upptagen = await sattet.arUpptagen();
    if (!upptagen) {
      await behandlaFilerna(portarna, sattet, { start, konfiguration }, framsteg);
    }
  } catch (felet) {
    const felposten = felpostenFor(felet);
    driftlogg.fel(felposten);
    revisionslogg.sammanstallning(
      sammanstall({ ...framsteg, utfall: "avbruten", fel: felposten.fel }),
    );
    return 1;
  }
  revisionslogg.sammanstallning(
    sammanstall({ ...framsteg, utfall: upptagen ? "upptagen" : "klar" }),
  );
  return 0;
};
