// Det gemensamma för proven av röktestets steg i tests/integration/rok/: körningen mot en falsk
// Drive och ett falskt moln, beviset för ett godkänt röktest och det som aldrig får synas.
import { inspect } from "node:util";

import { expect } from "vitest";

import {
  ANNAN_FIL_ID,
  ARTISTMAPPEN_ID,
  ENHET,
  NY_FIL_ID,
  SVARSTEXT,
  TOKEN,
  type FalskDrive,
} from "./falskDrive.ts";
import { FalsktMoln, langsam, MOLN_TOKEN, PROJEKT } from "./falsktMoln.ts";
import { korRoktestet, type Resultatet } from "./roktest.ts";

export const FILNAMN = "roktest-123-1.wav";
export const NAMNET_I_SORTERAT = "Ture Turbot - roktest-123-1.wav";
export const TAGGARNA = { genre: "House", artist: "Ture Turbot", titel: "roktest-123-1" };
export const GODKANT = {
  filnamn: FILNAMN,
  mapp: "Sorterat/House/Ture Turbot",
  md5Stammer: true,
  andringsdatumStammer: true,
  jobb: "lyckad",
  driftposter: true,
  revisionsrad: true,
  tid: expect.stringMatching(/^2027-01-10T08:0\d:\d{2}\.\d{3}Z$/) as unknown,
  utfall: "godkänt",
};

/** Det som aldrig får synas i beviset eller i ett fel. Alla påhittade id börjar likadant. */
const HEMLIGT = new RegExp(
  ["pahitta[dt]-", TOKEN, ENHET, MOLN_TOKEN, PROJEKT, SVARSTEXT, "https?:"].join("|"),
);

/** Vad körningarna av jobbet gör med röktestets fil. */
export interface Sorteringen {
  /** Så många körningar missar filen, eftersom den saknas i Drives listning (R16). */
  readonly missar?: number;
  /** Mappen som filen hamnar i, i stället för artistmappen. */
  readonly mappId?: string;
  readonly namn?: string;
  /** Fält som revisionsraden med `klar` har i stället för de rätta. */
  readonly raden?: object;
}

export interface Miljon {
  readonly drive: FalskDrive;
  readonly moln?: FalsktMoln;
  /** Hur lång tid varje anrop till Drive tar, i millisekunder. */
  readonly driveTar?: number;
  readonly sorteringen?: Sorteringen;
}

/** Raderna som jobbet skriver för filen, och en rad för en annan fil i samma körning. */
const revisionsraderna = (raden: object): object[] => {
  const paborjad = {
    logg: "revision",
    handelse: "flytt",
    status: "paborjad",
    filId: NY_FIL_ID,
    namnFore: FILNAMN,
    namnEfter: NAMNET_I_SORTERAT,
    mappFore: "Osorterat",
    mappEfter: "Sorterat/House/Ture Turbot",
    taggar: TAGGARNA,
  };
  const klar = { ...paborjad, status: "klar" };
  return [paborjad, { ...klar, ...raden }, { ...klar, filId: ANNAN_FIL_ID }];
};

const jobbetsArbete =
  (drive: FalskDrive, sorteringen: Sorteringen) =>
  (nummer: number): object[] => {
    const { missar = 0, mappId = ARTISTMAPPEN_ID, namn = NAMNET_I_SORTERAT } = sorteringen;
    if (nummer <= missar) {
      return [];
    }
    drive.flytta(mappId, namn);
    return revisionsraderna(sorteringen.raden ?? {});
  };

export const kor = ({
  drive,
  moln = new FalsktMoln(),
  driveTar = 0,
  sorteringen = {},
}: Miljon): Promise<Resultatet> => {
  const { klocka } = moln;
  moln.sortera = jobbetsArbete(drive, sorteringen);
  return korRoktestet({
    drive: { token: TOKEN, enhet: ENHET, hamta: langsam(klocka, driveTar, drive.hamta), klocka },
    molnet: { token: MOLN_TOKEN, projekt: PROJEKT, hamta: moln.hamta, klocka },
    filnamn: FILNAMN,
  });
};

export const texterna = ({ felen }: Resultatet): string[] => felen.map(({ message }) => message);

export const forvantaIngetHemligt = (resultatet: Resultatet): void => {
  expect(inspect(resultatet, { depth: null, showHidden: true })).not.toMatch(HEMLIGT);
};
