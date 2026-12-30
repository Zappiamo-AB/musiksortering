// En Drive i minnet som uppfyller porten `Drive` i docs/doman/kontextkarta.md, utan nät (T069,
// R22 punkt 5). Den antecknar varje anrop och kan kasta ett fel vid ett valt anrop. En flytt
// svarar som den delade enheten i R16, tabellen Kontrollerat i testmiljön.
import { createHash } from "node:crypto";

import type { Musikfil } from "../../src/sortering/doman/musikfil.ts";
import {
  Drivefel,
  type Drive,
  type Flytt,
  type NyMapp,
} from "../../src/sortering/tillampning/portar.ts";

export const ENHETEN = "pahittad-enhet";
export const MAPPTYPEN = "application/vnd.google-apps.folder";
export const DOKUMENTTYPEN = "application/vnd.google-apps.document";

/** Mapparna i enhetens rot, med namnen i specs/002-sortering/contracts/jobbet.md. */
export const MAPPARNA = ["Osorterat", "Sorterat", "Manuell hantering", "Dubbletter"] as const;

/** En fil som testet lägger i Drive. Utan innehåll saknar den MD5, som ett Google-dokument. */
export interface NyFil {
  readonly id: string;
  readonly namn: string;
  readonly foralder: string;
  readonly innehall?: Buffer;
  readonly mimeTyp?: string;
  readonly skapad?: Date;
  readonly andrad?: Date;
}

interface Post {
  readonly fil: Musikfil;
  readonly innehall: Buffer;
}

/** Filen som ett anrop gäller, och metodens namn i Drives API. */
interface Uppslaget {
  readonly id: string;
  readonly anrop: string;
}

/** Ett anrop till Drive, till exempel `lista` eller `lasIntervall fil-natt`. */
type Anropet = string;

const LANGE_SEDAN = new Date("2014-06-01T12:00:00Z");

/** Tiden för mapparna som tjänsten skapar. */
const NYSS = new Date("2027-01-10T08:00:00Z");

const md5 = (innehall: Buffer | string): string => createHash("md5").update(innehall).digest("hex");

/** Id för mappen med namnet, när den har lagts till med `medMapparna`. */
export const mappId = (namn: string): string => `mapp-${namn}`;

export class DriveIMinnet implements Drive {
  /** Varje anrop i ordning, också det som kastar ett fel. */
  readonly anropen: Anropet[] = [];
  readonly #poster = new Map<string, Post>();
  readonly #felen = new Map<number, Error>();

  laggFil({ innehall, ...filen }: NyFil): this {
    const fil: Musikfil = {
      mimeTyp: innehall === undefined ? DOKUMENTTYPEN : "application/octet-stream",
      skapad: LANGE_SEDAN,
      andrad: LANGE_SEDAN,
      ...filen,
      md5: innehall === undefined ? null : md5(innehall),
      storlek: innehall?.length ?? 0,
      markning: {},
    };
    this.#poster.set(fil.id, { fil, innehall: innehall ?? Buffer.alloc(0) });
    return this;
  }

  laggMapp(id: string, namn: string, foralder = ENHETEN): this {
    return this.laggFil({ id, namn, foralder, mimeTyp: MAPPTYPEN });
  }

  /** Mapparna i enhetens rot. */
  medMapparna(namnen: readonly string[] = MAPPARNA): this {
    namnen.forEach((namn) => this.laggMapp(mappId(namn), namn));
    return this;
  }

  /** Anropet med numret, räknat från 1 över alla metoder, kastar felet. */
  felVidAnrop(nummer: number, felet: Error): this {
    this.#felen.set(nummer, felet);
    return this;
  }

  /** Allt som ligger i Drive, för att jämföra före och efter en körning. */
  ogonblicksbild(): readonly Musikfil[] {
    return [...this.#poster.values()].map(({ fil }) => structuredClone(fil));
  }

  async lista(): Promise<readonly Musikfil[]> {
    await this.#anteckna("lista");
    return this.ogonblicksbild();
  }

  /**
   * Byten från och med `start` till och med `slut`, som i rubriken `Range`. Ett intervall förbi
   * filens slut är ett fel, eftersom Drive då svarar med färre byte än adaptern godtar.
   */
  async lasIntervall(id: string, start: number, slut: number): Promise<Uint8Array> {
    await this.#anteckna(`lasIntervall ${id}`);
    const posten = this.#poster.get(id);
    if (posten === undefined || slut >= posten.innehall.length) {
      throw new Error("Drive i minnet har inte intervallet");
    }
    return new Uint8Array(posten.innehall.subarray(start, slut + 1));
  }

  /** Filens uppgifter nu. Drive i minnet har ingen papperskorg, så svaret är aldrig null. */
  async lasFil(id: string): Promise<Musikfil> {
    await this.#anteckna(`lasFil ${id}`);
    return structuredClone(this.#posten({ id, anrop: "files.get" }).fil);
  }

  /** Skapar mappen och svarar med dess id. */
  async skapaMapp({ namn, foralder }: NyMapp): Promise<string> {
    await this.#anteckna(`skapaMapp ${namn}`);
    const id = `ny-mapp-${this.anropen.length.toString()}`;
    this.laggFil({ id, namn, foralder, mimeTyp: MAPPTYPEN, skapad: NYSS, andrad: NYSS });
    return id;
  }

  /** Flyttar filen och svarar med dess uppgifter efteråt. Vid ett fel har inget ändrats. */
  async flytta({ id, fran, till, namn, andrad, plats }: Flytt): Promise<Musikfil> {
    await this.#anteckna(`flytta ${id}`);
    const { fil, innehall } = this.#posten({ id, anrop: "files.update" });
    if (fil.foralder !== fran) {
      throw new Drivefel({ anrop: "files.update", status: 403 });
    }
    const markning = plats === undefined ? fil.markning : { ...fil.markning, plats: md5(plats) };
    const flyttad: Musikfil = { ...fil, foralder: till, namn, andrad, markning };
    this.#poster.set(id, { fil: flyttad, innehall });
    return structuredClone(flyttad);
  }

  #posten({ id, anrop }: Uppslaget): Post {
    const posten = this.#poster.get(id);
    if (posten === undefined) {
      throw new Drivefel({ anrop, status: 404 });
    }
    return posten;
  }

  #anteckna(anropet: Anropet): Promise<void> {
    this.anropen.push(anropet);
    const felet = this.#felen.get(this.anropen.length);
    return felet === undefined ? Promise.resolve() : Promise.reject(felet);
  }
}
