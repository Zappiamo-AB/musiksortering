// Det gemensamma för proven av röktestets steg i tests/integration/rok/: körningen mot en falsk
// Drive och ett falskt moln, beviset för ett godkänt röktest och det som aldrig får synas.
import { inspect } from "node:util";

import { expect } from "vitest";

import { ENHET, SVARSTEXT, TOKEN, type FalskDrive } from "./falskDrive.ts";
import { FalsktMoln, langsam, MOLN_TOKEN, PROJEKT } from "./falsktMoln.ts";
import { korRoktestet, type Resultatet } from "./roktest.ts";

export const FILNAMN = "roktest-123-1.wav";
export const GODKANT = {
  filnamn: FILNAMN,
  mapp: "Osorterat",
  md5Stammer: true,
  jobb: "lyckad",
  driftposter: true,
  tid: expect.stringMatching(/^2027-01-10T08:0\d:\d{2}\.\d{3}Z$/) as unknown,
  utfall: "godkänt",
};

/** Det som aldrig får synas i beviset eller i ett fel. Alla påhittade id börjar likadant. */
const HEMLIGT = new RegExp(
  ["pahitta[dt]-", TOKEN, ENHET, MOLN_TOKEN, PROJEKT, SVARSTEXT, "https?:"].join("|"),
);

export interface Miljon {
  readonly drive: FalskDrive;
  readonly moln?: FalsktMoln;
  /** Hur lång tid varje anrop till Drive tar, i millisekunder. */
  readonly driveTar?: number;
}

export const kor = ({
  drive,
  moln = new FalsktMoln(),
  driveTar = 0,
}: Miljon): Promise<Resultatet> =>
  korRoktestet({
    drive: { token: TOKEN, enhet: ENHET, hamta: langsam(moln.klocka, driveTar, drive.hamta) },
    molnet: { token: MOLN_TOKEN, projekt: PROJEKT, hamta: moln.hamta, klocka: moln.klocka },
    filnamn: FILNAMN,
  });

export const texterna = ({ felen }: Resultatet): string[] => felen.map(({ message }) => message);

export const forvantaIngetHemligt = (resultatet: Resultatet): void => {
  expect(inspect(resultatet, { depth: null, showHidden: true })).not.toMatch(HEMLIGT);
};
