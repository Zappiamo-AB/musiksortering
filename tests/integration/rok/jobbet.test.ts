// Röktestets steg med jobbet mot en falsk Cloud Run och en falsk Cloud Logging, utan nät: körningen,
// driftposterna, tidsgränserna och det som syns publikt (specs/002-sortering/research/R24, punkt 8,
// och specs/001-arbetssatt/research/R23, punkt 1, 6 och 7).
import { expect, test } from "vitest";

import { FalskDrive, NY_FIL_ID, SVARSTEXT } from "../../hjalp/falskDrive.ts";
import {
  FalsktMoln,
  molnfel,
  SLUT,
  START,
  type Handelsen,
  type Molnatgard,
} from "../../hjalp/falsktMoln.ts";
import { forvantaIngetHemligt, GODKANT, kor, texterna } from "../../hjalp/roktestprov.ts";

const UNDERKANT = { ...GODKANT, utfall: "underkänt" };
const INTE_KLART = { ...UNDERKANT, jobb: null, driftposter: null };
const INTE_LASTA = { ...UNDERKANT, driftposter: null };
const INGA_POSTER = { ...UNDERKANT, driftposter: false };
const INTE_KLAR_I_TID = 'Röktestet fallerade i steget "köra jobbet": körningen var inte klar i tid';
const POSTER_SAKNAS =
  'Röktestet fallerade i steget "läsa driftposterna": start och slut med slutkod 0 fanns inte i tid';
/** Fyra anrop till Drive går före jobbet: de två mapparna, uppladdningen och läsningen. */
const LANGSAM_DRIVE = 14_000;

const molnMed = (egenskaperna: Partial<FalsktMoln>): FalsktMoln =>
  Object.assign(new FalsktMoln(), egenskaperna);

test("jobbet körs en gång, och beviset har dess utfall och att driftposterna fanns", async () => {
  const moln = new FalsktMoln();

  const resultatet = await kor({ drive: new FalskDrive(), moln });

  expect(texterna(resultatet)).toEqual([]);
  expect(resultatet.bevis).toEqual(GODKANT);
  expect(moln.anropen.filter((anrop) => anrop === "starta")).toHaveLength(1);
  forvantaIngetHemligt(resultatet);
});

test("jobbet startas när filen ligger i Osorterat, och filen läggs sedan i papperskorgen", async () => {
  const drive = new FalskDrive();
  const vidStart: unknown[] = [];
  const moln = molnMed({ vidStart: () => vidStart.push(drive.poster.get(NY_FIL_ID)?.trashed) });

  await kor({ drive, moln });

  expect(vidStart).toEqual([false]);
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
});

test("en misslyckad körning underkänner röktestet, och filen läggs ändå i papperskorgen", async () => {
  const drive = new FalskDrive();

  const resultatet = await kor({ drive, moln: molnMed({ lyckas: false }) });

  expect(texterna(resultatet)).toEqual([
    'Röktestet fallerade i steget "köra jobbet": körningen lyckades inte',
  ]);
  expect(resultatet.bevis).toEqual({ ...INTE_LASTA, jobb: "misslyckad" });
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  forvantaIngetHemligt(resultatet);
});

const OFULLSTANDIGA: readonly { namn: string; handelserna: readonly Handelsen[] }[] = [
  { namn: "utan poster för körningen", handelserna: [] },
  { namn: "utan posten för start", handelserna: [SLUT] },
  { namn: "utan posten för slut", handelserna: [START] },
  { namn: "med slutkoden 1", handelserna: [START, { handelse: "slut", slutkod: 1 }] },
];

test.each(OFULLSTANDIGA)(
  "en logg $namn underkänner röktestet efter högst 20 sekunder",
  async ({ handelserna }) => {
    const drive = new FalskDrive();
    const moln = molnMed({ handelserna, korningenTar: 0 });

    const resultatet = await kor({ drive, moln });

    expect(texterna(resultatet)).toEqual([POSTER_SAKNAS]);
    expect(resultatet.bevis).toEqual(INGA_POSTER);
    expect(moln.klocka.gangen()).toBeGreaterThan(15_000);
    expect(moln.klocka.gangen()).toBeLessThanOrEqual(20_000);
    expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
    forvantaIngetHemligt(resultatet);
  },
);

test("en körning på 55 sekunder och poster som dröjer 15 sekunder hinner bli godkända", async () => {
  const moln = molnMed({ korningenTar: 55_000, posternaDrojer: 15_000 });

  const resultatet = await kor({ drive: new FalskDrive(), moln });

  expect(texterna(resultatet)).toEqual([]);
  expect(resultatet.bevis).toEqual(GODKANT);
});

interface Langsamt {
  readonly namn: string;
  readonly driveTar: number;
  readonly korningenTar: number;
  /** Väntan avbryts senast då, i millisekunder från testets start. */
  readonly senast: number;
  readonly fel: string;
  readonly bevis: object;
}

const LANGSAMMA: readonly Langsamt[] = [
  {
    namn: "en körning som inte blir klar avbryts efter högst 60 sekunder",
    driveTar: 0,
    korningenTar: 600_000,
    senast: 60_000,
    fel: INTE_KLAR_I_TID,
    bevis: INTE_KLART,
  },
  {
    namn: "väntan på körningen avbryts 90 sekunder efter testets start när Drive är långsam",
    driveTar: LANGSAM_DRIVE,
    korningenTar: 600_000,
    senast: 90_000,
    fel: INTE_KLAR_I_TID,
    bevis: INTE_KLART,
  },
  {
    namn: "väntan på posterna avbryts 90 sekunder efter testets start när Drive är långsam",
    driveTar: LANGSAM_DRIVE,
    korningenTar: 25_000,
    senast: 90_000,
    fel: POSTER_SAKNAS,
    bevis: INGA_POSTER,
  },
];

test.each(LANGSAMMA)("$namn, och filen läggs i papperskorgen", async (fallet) => {
  const { driveTar, korningenTar, senast, fel, bevis } = fallet;
  const drive = new FalskDrive();
  const moln = molnMed({ korningenTar, posternaDrojer: 600_000 });

  const resultatet = await kor({ drive, moln, driveTar });

  const stadningenBorjade = moln.klocka.gangen() - driveTar;
  expect(texterna(resultatet)).toEqual([fel]);
  expect(resultatet.bevis).toEqual(bevis);
  expect(stadningenBorjade).toBeGreaterThan(senast - 5_000);
  expect(stadningenBorjade).toBeLessThanOrEqual(senast);
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
});

interface Atgarden {
  readonly atgard: Molnatgard;
  readonly steg: string;
  readonly tjanst: string;
  readonly bevis: object;
}

const ATGARDERNA: readonly Atgarden[] = [
  { atgard: "starta", steg: "starta jobbet", tjanst: "Cloud Run", bevis: INTE_KLART },
  { atgard: "läs körningen", steg: "köra jobbet", tjanst: "Cloud Run", bevis: INTE_KLART },
  { atgard: "läs loggen", steg: "läsa driftposterna", tjanst: "Cloud Logging", bevis: INTE_LASTA },
];

test.each(ATGARDERNA)(
  "ett fel från $tjanst i åtgärden $atgard visar bara steget och HTTP-statusen",
  async ({ atgard, steg, bevis }) => {
    const drive = new FalskDrive();
    const moln = new FalsktMoln();
    moln.storningar.set(atgard, molnfel(403));

    const resultatet = await kor({ drive, moln });

    expect(texterna(resultatet)).toEqual([`Röktestet fallerade i steget "${steg}": HTTP 403`]);
    expect(resultatet.bevis).toEqual(bevis);
    expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
    forvantaIngetHemligt(resultatet);
  },
);

test.each(ATGARDERNA)(
  "ett svar från $tjanst som inte är JSON i åtgärden $atgard visar bara steget",
  async ({ atgard, steg, tjanst, bevis }) => {
    const moln = new FalsktMoln();
    moln.storningar.set(atgard, (adress) => new Response(`${SVARSTEXT} ${adress}`));

    const resultatet = await kor({ drive: new FalskDrive(), moln });

    expect(texterna(resultatet)).toEqual([
      `Röktestet fallerade i steget "${steg}": inget läsbart svar från ${tjanst}`,
    ]);
    expect(resultatet.bevis).toEqual(bevis);
    forvantaIngetHemligt(resultatet);
  },
);

test.each(ATGARDERNA)(
  "ett uteblivet svar från $tjanst i åtgärden $atgard avbryts inom 90 sekunder, och filen läggs i papperskorgen",
  async ({ atgard, steg, tjanst }) => {
    const drive = new FalskDrive();
    const moln = molnMed({ korningenTar: 25_000 });
    moln.hanger.add(atgard);

    const resultatet = await kor({ drive, moln, driveTar: LANGSAM_DRIVE });

    expect(texterna(resultatet)).toEqual([
      `Röktestet fallerade i steget "${steg}": inget läsbart svar från ${tjanst}`,
    ]);
    expect(moln.klocka.gangen() - LANGSAM_DRIVE).toBeLessThanOrEqual(90_000);
    expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  },
);
