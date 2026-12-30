// Provkörningen (FR-022, R19 punkt 3 i specs/002-sortering): genomgången och besluten för filerna
// i Osorterat, utan att något ändras i Drive. Den får bara porten som läser.
import { besluta } from "../doman/beslut.ts";
import { kontrolleraKonfigurationen, type Konfiguration } from "../doman/konfiguration.ts";
import { iOrdning } from "../doman/ordning.ts";
import { uppdateraIndex } from "../doman/platsindex.ts";
import { sammanstall } from "../doman/sammanstallning.ts";
import { gaIgenom } from "./genomgang.ts";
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
import { paborjadRad, type AvgjordFil } from "./revisionsrad.ts";

export interface Provkorningsportar {
  /** Den delade enhetens id, som också är id:t för dess rot. */
  readonly enhet: string;
  readonly drive: DriveLasbar;
  readonly klocka: Klocka;
  readonly konfiguration: Konfigurationslasare;
  readonly tagglasare: Tagglasare;
  readonly revisionslogg: Revisionslogg;
  readonly driftlogg: Pick<Driftlogg, "fel">;
}

/** Det som körningen har hunnit med, också när ett fel avbryter den. */
interface Framsteg {
  readonly avgjorda: AvgjordFil[];
  /** Filerna i Osorterat som inte har fått något beslut. */
  kvar: number;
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

/** Går igenom enheten och avgör filerna i ordning, tills de är slut eller tidsbudgeten är det. */
const behandlaFilerna = async (
  portarna: Provkorningsportar,
  { start, konfiguration }: { readonly start: Date; readonly konfiguration: Konfiguration },
  framsteg: Framsteg,
): Promise<void> => {
  const { enhet, drive, revisionslogg } = portarna;
  const { mappar, tidsbudgetMinuter } = konfiguration.installningar;
  const tidenSlut = start.getTime() + tidsbudgetMinuter * MS_PER_MINUT;

  const genomgangen = gaIgenom({ id: enhet, innehall: await drive.lista() }, mappar);
  framsteg.kvar = genomgangen.osorterat.length;
  let index = genomgangen.index;
  const lasningen = lasIForvag(portarna, {
    filerna: iOrdning(genomgangen.osorterat),
    installningar: konfiguration.installningar,
    tidenSlut,
  });
  for await (const { fil, taggar, nu } of lasningen) {
    const avgjord = { fil, taggar, beslut: besluta({ fil, taggar, index, konfiguration, nu }) };
    const raden = paborjadRad(avgjord, mappar);
    if (raden !== null) {
      revisionslogg.rad(raden);
    }
    index = uppdateraIndex(index, fil.id, avgjord.beslut);
    framsteg.avgjorda.push(avgjord);
    framsteg.kvar -= 1;
  }
};

/** Kör en provkörning och svarar med jobbets slutkod. Kastar inget. */
export const provkor = async (portarna: Provkorningsportar): Promise<Slutkod> => {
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

  try {
    await behandlaFilerna(portarna, { start, konfiguration }, framsteg);
  } catch (felet) {
    const felposten = felpostenFor(felet);
    driftlogg.fel(felposten);
    revisionslogg.sammanstallning(
      sammanstall({ ...framsteg, utfall: "avbruten", fel: felposten.fel }),
    );
    return 1;
  }
  revisionslogg.sammanstallning(sammanstall({ ...framsteg, utfall: "klar" }));
  return 0;
};
