// Röktestets steg mot en falsk Drive, utan nät: filen, städningen och det som syns publikt
// (specs/001-arbetssatt/research/R23, punkt 1, 6 och 7).
import { inspect } from "node:util";

import { expect, test } from "vitest";

import {
  driveFel,
  ENHET,
  FalskDrive,
  mappIPapperskorgen,
  NY_FIL_ID,
  OSORTERAT_ID,
  SORTERAT_ID,
  SVARSTEXT,
  TOKEN,
  type Atgard,
} from "../../hjalp/falskDrive.ts";
import { korRoktestet, tystWav, type Resultatet } from "../../hjalp/roktest.ts";

const FILNAMN = "roktest-123-1.wav";
const TIDEN = "2027-01-10T08:00:00.000Z";
const GODKANT = {
  filnamn: FILNAMN,
  mapp: "Osorterat",
  md5Stammer: true,
  tid: TIDEN,
  utfall: "godkänt",
};
const INTE_LAST = { ...GODKANT, mapp: null, md5Stammer: null, utfall: "underkänt" };
/** Det som aldrig får synas i beviset eller i ett fel. Alla påhittade id börjar likadant. */
const HEMLIGT = new RegExp(["pahitta[dt]-", TOKEN, ENHET, SVARSTEXT, "https?:"].join("|"));

const kor = (drive: FalskDrive): Promise<Resultatet> =>
  korRoktestet(
    { token: TOKEN, enhet: ENHET, hamta: drive.hamta },
    { filnamn: FILNAMN, nu: () => new Date(TIDEN) },
  );

const texterna = ({ felen }: Resultatet): string[] => felen.map(({ message }) => message);

const forvantaIngetHemligt = (resultatet: Resultatet): void => {
  expect(inspect(resultatet, { depth: null, showHidden: true })).not.toMatch(HEMLIGT);
};

test("filen läggs i Osorterat med rätt innehåll och beviset har bara de publika uppgifterna", async () => {
  const drive = new FalskDrive();

  const resultatet = await kor(drive);

  expect(texterna(resultatet)).toEqual([]);
  expect(resultatet.bevis).toEqual(GODKANT);
  expect(drive.poster.get(NY_FIL_ID)).toMatchObject({
    name: FILNAMN,
    parents: [OSORTERAT_ID],
    innehall: tystWav(),
  });
  forvantaIngetHemligt(resultatet);
});

test("bara röktestets egen fil läggs i papperskorgen, och inget raderas för gott", async () => {
  const drive = new FalskDrive();

  await kor(drive);

  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  expect(drive.anropen.filter((anrop) => anrop.startsWith("DELETE"))).toEqual([]);
});

test("ljudfilen är en WAV-fil med tystnad", () => {
  const filen = tystWav();

  expect(filen.toString("ascii", 0, 4)).toBe("RIFF");
  expect(filen.readUInt32LE(4)).toBe(filen.length - 8);
  expect(filen.toString("ascii", 8, 12)).toBe("WAVE");
  expect(filen.subarray(44).length).toBeGreaterThan(0);
  expect(filen.subarray(44).every((byte) => byte === 0)).toBe(true);
});

test.each([
  {
    namn: "fel MD5",
    uppgifter: { md5Checksum: "0".repeat(32) },
    iakttaget: { md5Stammer: false },
    fel: "MD5 stämmer inte",
  },
  {
    namn: "fel mapp",
    uppgifter: { parents: [SORTERAT_ID] },
    iakttaget: { mapp: null },
    fel: "filen ligger inte i Osorterat",
  },
])(
  "$namn underkänner röktestet, och filen läggs ändå i papperskorgen",
  async ({ uppgifter, iakttaget, fel }) => {
    const drive = new FalskDrive();
    drive.falskaUppgifter = uppgifter;

    const resultatet = await kor(drive);

    expect(texterna(resultatet)).toEqual([expect.stringContaining(fel)]);
    expect(resultatet.bevis).toEqual({ ...GODKANT, ...iakttaget, utfall: "underkänt" });
    expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
    forvantaIngetHemligt(resultatet);
  },
);

interface FelFranDrive {
  readonly atgard: Atgard;
  readonly status: number;
  readonly steg: string;
  readonly iPapperskorgen: readonly string[];
  readonly bevis: object;
}

const FEL_FRAN_DRIVE: readonly FelFranDrive[] = [
  {
    atgard: "sök",
    status: 401,
    steg: "hitta mappen Osorterat",
    iPapperskorgen: [],
    bevis: INTE_LAST,
  },
  {
    atgard: "ladda upp",
    status: 403,
    steg: "ladda upp filen",
    iPapperskorgen: [],
    bevis: INTE_LAST,
  },
  {
    atgard: "läs",
    status: 500,
    steg: "läsa filen",
    iPapperskorgen: [NY_FIL_ID],
    bevis: INTE_LAST,
  },
  {
    atgard: "ändra",
    status: 404,
    steg: "lägga filen i papperskorgen",
    iPapperskorgen: [],
    bevis: { ...GODKANT, utfall: "underkänt" },
  },
];

test.each(FEL_FRAN_DRIVE)(
  "ett fel från Drive i åtgärden $atgard visar bara steget och HTTP-statusen",
  async ({ atgard, status, steg, iPapperskorgen, bevis }) => {
    const drive = new FalskDrive();
    drive.storningar.set(atgard, driveFel(status));

    const resultatet = await kor(drive);

    expect(texterna(resultatet)).toEqual([
      `Röktestet fallerade i steget "${steg}": HTTP ${String(status)}`,
    ]);
    expect(resultatet.bevis).toEqual(bevis);
    expect(drive.papperskorgen()).toEqual(iPapperskorgen);
    forvantaIngetHemligt(resultatet);
  },
);

test("ett fel i städningen döljer inte felet i kontrollen", async () => {
  const drive = new FalskDrive();
  drive.storningar.set("läs", driveFel(500)).set("ändra", driveFel(403));

  expect(texterna(await kor(drive))).toEqual([
    expect.stringContaining("HTTP 500"),
    expect.stringContaining("HTTP 403"),
  ]);
});

test.each([
  { namn: "Osorterat", id: OSORTERAT_ID },
  { namn: "Sorterat", id: SORTERAT_ID },
])("utan mappen $namn i roten laddas ingen fil upp", async ({ namn, id }) => {
  const drive = new FalskDrive();
  drive.poster.delete(id);

  const resultatet = await kor(drive);

  expect(texterna(resultatet)).toEqual([expect.stringContaining(`hitta mappen ${namn}`)]);
  expect(resultatet.bevis).toEqual(INTE_LAST);
  expect(drive.poster.has(NY_FIL_ID)).toBe(false);
});

test("en mapp Osorterat i papperskorgen väljs inte", async () => {
  const drive = new FalskDrive();
  drive.poster.set(OSORTERAT_ID, mappIPapperskorgen("Osorterat"));

  const resultatet = await kor(drive);

  expect(texterna(resultatet)).toEqual([expect.stringContaining("hitta mappen Osorterat")]);
  expect(drive.poster.has(NY_FIL_ID)).toBe(false);
});

test.each([
  {
    namn: "inget svar",
    svaret: (adress: string): Response => {
      throw new TypeError(`fetch failed ${adress}`, { cause: new Error(SVARSTEXT) });
    },
  },
  {
    namn: "ett svar som inte är JSON",
    svaret: (adress: string) => new Response(`${SVARSTEXT} ${adress}`),
  },
])("$namn från Drive visar bara steget", async ({ svaret }) => {
  const drive = new FalskDrive();
  drive.storningar.set("läs", svaret);

  const resultatet = await kor(drive);

  expect(texterna(resultatet)).toEqual([
    'Röktestet fallerade i steget "läsa filen": inget läsbart svar från Drive',
  ]);
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  forvantaIngetHemligt(resultatet);
});
