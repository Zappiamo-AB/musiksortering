// En provkörning i tillämpningen med falska portar, för enhetstesterna i
// tests/unit/sortering/tillampning/. Loggarna samlar det som körningen skriver.
import type { Taggar } from "../../src/sortering/doman/taggar.ts";
import { provkor } from "../../src/sortering/tillampning/provkorning.ts";
import { DriveIMinnet, ENHETEN, mappId, type NyFil } from "./driveIMinnet.ts";
import { GENRER, INSTALLNINGAR, NU, taggarna } from "./sortering.ts";

export type Portarna = Parameters<typeof provkor>[0];

export const OSORTERAT = mappId("Osorterat");
export const SORTERAT = mappId("Sorterat");

export interface Forutsattningar {
  readonly drive?: DriveIMinnet;
  /** Taggarna per fil-id. En fil som inte står här har taggarna i US1 scenario 1. */
  readonly taggar?: Readonly<Record<string, Taggar | null>>;
  /** Körs när filens taggar läses, till exempel för att flytta fram klockan. */
  readonly vidLasning?: (id: string) => void;
  /** Körs när en revisionsrad skrivs. */
  readonly vidRad?: (raden: Rad) => void;
  readonly konfiguration?: Portarna["konfiguration"];
  /** Ersätter läsaren som ger `taggar`, till exempel med en `StyrdLasare`. */
  readonly tagglasare?: Portarna["tagglasare"];
  /** Antalet låtar i en begränsad körning (FR-022a). */
  readonly hogst?: number | undefined;
}

/** En klocka som testet flyttar fram. */
export class StalldKlocka {
  #tid = NU.getTime();

  nu(): Date {
    return new Date(this.#tid);
  }

  framMinuter(minuter: number): void {
    this.#tid += minuter * 60_000;
  }
}

/** En påhittad ljudfil i Osorterat. Innehållet är id:t, eftersom taggarna är falska här. */
export const ljudfilen = (id: string, andrat: Partial<NyFil> = {}): NyFil => ({
  id,
  namn: `${id}.mp3`,
  foralder: OSORTERAT,
  innehall: Buffer.from(id),
  ...andrat,
});

/** En Drive med mapparna i roten och filerna. */
export const driveMed = (...filerna: readonly NyFil[]): DriveIMinnet => {
  const drive = new DriveIMinnet().medMapparna();
  filerna.forEach((filen) => drive.laggFil(filen));
  return drive;
};

const giltigKonfiguration: Portarna["konfiguration"] = {
  las: () => Promise.resolve({ genrer: GENRER, installningar: INSTALLNINGAR }),
};

type Rad = Parameters<Portarna["revisionslogg"]["rad"]>[0];
type Sammanstallningen = Parameters<Portarna["revisionslogg"]["sammanstallning"]>[0];
type Felposten = Parameters<Portarna["driftlogg"]["fel"]>[0];

/** Portarna som en körning och en provkörning delar, och det som skrivs i loggarna. */
export const portarnaMed = (
  {
    drive = driveMed(),
    taggar = {},
    vidLasning,
    vidRad,
    konfiguration,
    tagglasare,
  }: Forutsattningar,
  klocka: StalldKlocka,
) => {
  const rader: Rad[] = [];
  const sammanstallningar: Sammanstallningen[] = [];
  const felposter: Felposten[] = [];
  /** Id för filerna vars taggar lästes, i ordning. */
  const lasta: string[] = [];

  const portarna = {
    enhet: ENHETEN,
    drive,
    klocka,
    konfiguration: konfiguration ?? giltigKonfiguration,
    tagglasare: tagglasare ?? {
      las: async ({ id }) => {
        lasta.push(id);
        await Promise.resolve();
        vidLasning?.(id);
        const filens = taggar[id];
        return filens === undefined ? taggarna() : filens;
      },
    },
    revisionslogg: {
      rad: (raden) => {
        rader.push(raden);
        vidRad?.(raden);
      },
      sammanstallning: (posten) => {
        sammanstallningar.push(posten);
      },
    },
    driftlogg: {
      fel: (posten) => {
        felposter.push(posten);
      },
    },
  } satisfies Portarna;
  return { portarna, skrivet: { rader, sammanstallningar, felposter, lasta } };
};

/** Kör provkörningen och svarar med slutkoden och det som skrevs i loggarna. */
export const korProvkorningen = async (
  forutsattningarna: Forutsattningar,
  klocka = new StalldKlocka(),
) => {
  const { portarna, skrivet } = portarnaMed(forutsattningarna, klocka);
  return { slutkod: await provkor(portarna, forutsattningarna.hogst), ...skrivet };
};
