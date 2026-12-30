// Miljön som adaptrarna för Drive får i testerna: det falska nätet, väntan och omförsöken antecknade
// i stället för utförda, och de påhittade filerna (T077 och T171 i specs/002-sortering).
import { expect } from "vitest";

import type { Drivemiljo } from "../../src/sortering/adaptrar/drive.ts";
import { Drivefel, type Flytt, type Omforsok } from "../../src/sortering/tillampning/portar.ts";
import { DOKUMENTTYPEN, ENHETEN, MAPPTYPEN } from "./driveIMinnet.ts";
import { SVARSTEXT, type FalsktDriveApi } from "./falsktDriveApi.ts";

const TIDERNA = {
  createdTime: "2027-01-09T12:00:00.000Z",
  modifiedTime: "2014-06-01T12:00:00.000Z",
};
export const TIDERNA_LASTA = {
  skapad: new Date("2027-01-09T12:00:00Z"),
  andrad: new Date("2014-06-01T12:00:00Z"),
};

export const LJUDFILEN = {
  id: "fil-natt",
  name: "natt.mp3",
  mimeType: "audio/mpeg",
  parents: ["mapp-osorterat"],
  md5Checksum: "0123456789abcdef0123456789abcdef",
  size: "1000",
  trashed: false,
  appProperties: { plats: "pahittat-hashvarde" },
  ...TIDERNA,
  lastModifyingUser: { displayName: "Påhittad Person" },
};
export const MAPPEN = {
  id: "mapp-osorterat",
  name: "Osorterat",
  mimeType: MAPPTYPEN,
  parents: [ENHETEN],
  trashed: false,
  ...TIDERNA,
};
export const DOKUMENTET = { ...MAPPEN, id: "dokument", name: "x.mp3", mimeType: DOKUMENTTYPEN };

/** Flytten av LJUDFILEN i US1 scenario 1. */
export const FLYTTEN: Flytt = {
  id: "fil-natt",
  fran: "mapp-osorterat",
  till: "mapp-ture",
  namn: "Ture Turbot - Natt i Linköping.mp3",
  andrad: TIDERNA_LASTA.andrad,
  plats: "House/Ture Turbot/Ture Turbot - Natt i Linköping.mp3",
};

/** Miljön mot det falska nätet. Utan en egen väntan är varje väntan slut direkt. */
export const enDrivemiljo = (api: FalsktDriveApi, vanta?: Drivemiljo["vanta"]) => {
  const vantat: number[] = [];
  const omforsoken: Omforsok[] = [];
  const antecknaVantan = (millisekunder: number): Promise<void> => {
    vantat.push(millisekunder);
    return Promise.resolve();
  };
  const miljon: Drivemiljo = {
    enhet: ENHETEN,
    klient: api.klient(),
    vanta: vanta ?? antecknaVantan,
    driftlogg: {
      omforsok: (posten) => {
        omforsoken.push(posten);
      },
    },
  };
  return { miljon, vantat, omforsoken };
};

/** En väntan före omförsök som pågår tills testet släpper den eller signalen avbryter den. */
export class StyrdVantan {
  readonly #borjat = Promise.withResolvers<undefined>();
  readonly #slappt = Promise.withResolvers<undefined>();
  readonly #signaler: (AbortSignal | undefined)[] = [];

  /** Klart när den första väntan har börjat. */
  readonly borjat = this.#borjat.promise;

  readonly vanta = (_millisekunder: number, signal?: AbortSignal): Promise<void> => {
    this.#signaler.push(signal);
    this.#borjat.resolve(undefined);
    const avbruten = new Promise<never>((_, avbryt) => {
      signal?.addEventListener("abort", () => {
        avbryt(new DOMException("avbrutet", "AbortError"));
      });
    });
    return Promise.race([this.#slappt.promise, avbruten]);
  };

  /** Om det finns en väntan och varje väntan har fått en signal som är avbruten. */
  avbruten(): boolean {
    return this.#signaler.length > 0 && this.#signaler.every((en) => en?.aborted === true);
  }

  /** Avslutar all väntan som inte är avbruten. */
  slapp(): void {
    this.#slappt.resolve(undefined);
  }
}

/** Texterna som ett fel aldrig får ha: id, filnamn, adress och svarets text. */
const HEMLIGT = [ENHETEN, "fil-natt", "natt.mp3", "googleapis", SVARSTEXT];

/** Kontrollerar att anropet slutade med ett Drivefel som går att logga. */
export const kontrolleraDrivefelet = (
  utfallet: PromiseSettledResult<unknown>,
  anrop: string,
): void => {
  const felet: unknown = utfallet.status === "rejected" ? utfallet.reason : undefined;
  expect(felet).toBeInstanceOf(Drivefel);
  expect(felet).toMatchObject({ anrop });
  expect(HEMLIGT.filter((texten) => String(felet).includes(texten))).toEqual([]);
};
