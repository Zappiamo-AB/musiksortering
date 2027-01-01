// En Drive i minnet som uppfyller porten `Drive` i docs/doman/kontextkarta.md, utan nät (T069,
// R22 punkt 5). Den antecknar varje anrop och kan kasta ett fel vid ett valt anrop. En flytt
// svarar som den delade enheten i R16, tabellen Kontrollerat i testmiljön. Testet kan ändra en fil
// eller avbryta ett anrop medan en körning pågår, precis före eller efter att anropet har gjorts.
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
  readonly markning?: Musikfil["markning"];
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

/** Det som händer vid ett anrop. Kastar det ett fel blir felet anropets svar. */
type Handelsen = () => void;

/** En fil och dess sökväg från enhetens rot. */
export interface FilPaPlats {
  readonly sokvag: string;
  readonly md5: string | null;
}

const LANGE_SEDAN = new Date("2014-06-01T12:00:00Z");

/** Tiden för mapparna som tjänsten skapar. */
const NYSS = new Date("2027-01-10T08:00:00Z");

/** Märkningen av en mapp som är en skapad genre (R26 punkt 5). */
const GENREMARKNINGEN = { genre: "skapad" } as const;

const md5 = (innehall: Buffer | string): string => createHash("md5").update(innehall).digest("hex");

/** Id för mappen med namnet, när den har lagts till med `medMapparna`. */
export const mappId = (namn: string): string => `mapp-${namn}`;

export class DriveIMinnet implements Drive {
  /** Varje anrop i ordning, också det som kastar ett fel. */
  readonly anropen: Anropet[] = [];
  readonly #poster = new Map<string, Post>();
  readonly #felen = new Map<number, Error>();
  readonly #fore = new Map<Anropet, Handelsen>();
  readonly #efter = new Map<Anropet, Handelsen>();
  readonly #papperskorgen = new Set<string>();

  laggFil({ innehall, ...filen }: NyFil): this {
    const fil: Musikfil = {
      mimeTyp: innehall === undefined ? DOKUMENTTYPEN : "application/octet-stream",
      skapad: LANGE_SEDAN,
      andrad: LANGE_SEDAN,
      markning: {},
      ...filen,
      md5: innehall === undefined ? null : md5(innehall),
      storlek: innehall?.length ?? 0,
    };
    this.#poster.set(fil.id, { fil, innehall: innehall ?? Buffer.alloc(0) });
    return this;
  }

  laggMapp(id: string, namn: string, foralder = ENHETEN): this {
    return this.laggFil({ id, namn, foralder, mimeTyp: MAPPTYPEN });
  }

  /** En mapp som är märkt som en skapad genre (R26 punkt 5). */
  laggGenre(mappen: Pick<NyFil, "id" | "namn" | "foralder" | "skapad">): this {
    return this.laggFil({ ...mappen, mimeTyp: MAPPTYPEN, markning: GENREMARKNINGEN });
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

  /** Händer en gång, nästa gång anropet görs, innan Drive har gjort något. */
  foreAnrop(anropet: Anropet, handelsen: Handelsen): this {
    this.#fore.set(anropet, handelsen);
    return this;
  }

  /** Händer en gång, nästa gång anropet görs, när Drive har gjort det men inte har svarat. */
  efterAnrop(anropet: Anropet, handelsen: Handelsen): this {
    this.#efter.set(anropet, handelsen);
    return this;
  }

  /** Ändrar filen i Drive, som när en DJ byter namn på den eller flyttar den. */
  andra(id: string, andringen: Partial<Musikfil>): void {
    const { fil, innehall } = this.#posten({ id, anrop: "files.update" });
    this.#poster.set(id, { fil: { ...fil, ...andringen }, innehall });
  }

  /** Lägger filen i papperskorgen. Den har kvar sin förälder. */
  slang({ id }: Pick<Musikfil, "id">): void {
    this.#papperskorgen.add(id);
  }

  /** Allt som ligger i Drive, för att jämföra före och efter en körning. */
  ogonblicksbild(): readonly Musikfil[] {
    return [...this.#poster.values()].map(({ fil }) => structuredClone(fil));
  }

  /** Alla filer utom mapparna, i ordning efter sökvägen. */
  filerna(): readonly FilPaPlats[] {
    return this.ogonblicksbild()
      .filter(({ mimeTyp }) => mimeTyp !== MAPPTYPEN)
      .map((fil) => ({ sokvag: this.#sokvagen(fil), md5: fil.md5 }))
      .sort((a, b) => a.sokvag.localeCompare(b.sokvag, "sv"));
  }

  /** Mapparnas sökvägar, i ordning. En mapp som finns två gånger står två gånger. */
  mapparna(): readonly string[] {
    return this.#sokvagarna(({ mimeTyp }) => mimeTyp === MAPPTYPEN);
  }

  /** Sökvägarna till mapparna som är märkta som en skapad genre, i ordning. */
  skapadeGenrer(): readonly string[] {
    return this.#sokvagarna(({ markning }) => markning["genre"] === GENREMARKNINGEN.genre);
  }

  lista(): Promise<readonly Musikfil[]> {
    return this.#gor("lista", () =>
      this.ogonblicksbild().filter(({ id }) => !this.#papperskorgen.has(id)),
    );
  }

  /**
   * Byten från och med `start` till och med `slut`, som i rubriken `Range`. Ett intervall förbi
   * filens slut är ett fel, eftersom Drive då svarar med färre byte än adaptern godtar.
   */
  lasIntervall(id: string, start: number, slut: number): Promise<Uint8Array> {
    return this.#gor(`lasIntervall ${id}`, () => {
      const posten = this.#poster.get(id);
      if (posten === undefined || slut >= posten.innehall.length) {
        throw new Error("Drive i minnet har inte intervallet");
      }
      return new Uint8Array(posten.innehall.subarray(start, slut + 1));
    });
  }

  /** Filens uppgifter nu, eller null när den ligger i papperskorgen. */
  lasFil(id: string): Promise<Musikfil | null> {
    return this.#gor(`lasFil ${id}`, () => {
      const { fil } = this.#posten({ id, anrop: "files.get" });
      return this.#papperskorgen.has(id) ? null : structuredClone(fil);
    });
  }

  /** Skapar mappen, märkt när den är en skapad genre, och svarar med dess id. */
  skapaMapp({ namn, foralder, skapadGenre = false }: NyMapp): Promise<string> {
    return this.#gor(`skapaMapp ${namn}`, () => {
      const id = `ny-mapp-${this.anropen.length.toString()}`;
      const markning = skapadGenre ? GENREMARKNINGEN : {};
      const tiderna = { skapad: NYSS, andrad: NYSS };
      this.laggFil({ id, namn, foralder, mimeTyp: MAPPTYPEN, ...tiderna, markning });
      return id;
    });
  }

  /** Märker en mapp som finns som en skapad genre. Övrig märkning är kvar. */
  markaSomGenre(id: string): Promise<void> {
    return this.#gor(`markaSomGenre ${id}`, () => {
      const { fil } = this.#posten({ id, anrop: "files.update" });
      this.andra(id, { markning: { ...fil.markning, ...GENREMARKNINGEN } });
    });
  }

  /** Flyttar filen och svarar med dess uppgifter efteråt. */
  flytta(flytten: Flytt): Promise<Musikfil> {
    return this.#gor(`flytta ${flytten.id}`, () => this.#flytta(flytten));
  }

  /** Vid ett fel har inget ändrats. */
  #flytta({ id, fran, till, namn, andrad, plats }: Flytt): Musikfil {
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

  /** Sökvägarna till det som uppfyller villkoret, i ordning. */
  #sokvagarna(villkoret: (fil: Musikfil) => boolean): readonly string[] {
    return this.ogonblicksbild()
      .filter(villkoret)
      .map((fil) => this.#sokvagen(fil))
      .sort((a, b) => a.localeCompare(b, "sv"));
  }

  #sokvagen({ namn, foralder }: Musikfil): string {
    const mappen = this.#poster.get(foralder);
    return mappen === undefined ? namn : `${this.#sokvagen(mappen.fil)}/${namn}`;
  }

  /** Antecknar anropet och gör det, med det som testet har bestämt ska hända före och efter. */
  async #gor<Svaret>(anropet: Anropet, utfor: () => Svaret): Promise<Svaret> {
    this.anropen.push(anropet);
    await Promise.resolve();
    const felet = this.#felen.get(this.anropen.length);
    if (felet !== undefined) {
      throw felet;
    }
    this.#hand(this.#fore, anropet);
    const svaret = utfor();
    this.#hand(this.#efter, anropet);
    return svaret;
  }

  #hand(handelserna: Map<Anropet, Handelsen>, anropet: Anropet): void {
    const handelsen = handelserna.get(anropet);
    handelserna.delete(anropet);
    handelsen?.();
  }
}
