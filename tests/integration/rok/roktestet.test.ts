// Röktestets steg mot en falsk Drive, utan nät: filen, städningen och det som syns publikt
// (specs/001-arbetssatt/research/R23, punkt 1, 6 och 7, och specs/002-sortering/research/R24, punkt 12).
import { expect, test } from "vitest";

import {
  ARTISTMAPPEN_ID,
  driveFel,
  FalskDrive,
  HOUSE_ID,
  MANUELL_ID,
  mappIPapperskorgen,
  NY_FIL_ID,
  OSORTERAT_ID,
  SORTERAT_ID,
  SVARSTEXT,
  type Atgard,
} from "../../hjalp/falskDrive.ts";
import { FalsktMoln } from "../../hjalp/falsktMoln.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import {
  FILNAMN,
  forvantaIngetHemligt,
  GODKANT,
  kor,
  NAMNET_I_SORTERAT,
  TAGGARNA,
  texterna,
  type Sorteringen,
} from "../../hjalp/roktestprov.ts";

/** Filen gick inte att läsa ur Drive, men jobbet kördes. */
const INTE_LAST = {
  ...GODKANT,
  mapp: null,
  md5Stammer: null,
  andringsdatumStammer: null,
  utfall: "underkänt",
};
/** Ingen fil laddades upp, så jobbet startades inte. */
const INGET_JOBB = { ...INTE_LAST, jobb: null, driftposter: null, revisionsrad: null };

test("filen sorteras till artistens mapp och beviset har bara de publika uppgifterna", async () => {
  const drive = new FalskDrive();

  const resultatet = await kor({ drive });

  expect(texterna(resultatet)).toEqual([]);
  expect(resultatet.bevis).toEqual(GODKANT);
  expect(drive.poster.get(NY_FIL_ID)).toMatchObject({
    name: NAMNET_I_SORTERAT,
    parents: [ARTISTMAPPEN_ID],
  });
  forvantaIngetHemligt(resultatet);
});

test("filen läggs i Osorterat med taggar, en titel för körningen och tider 10 minuter bakåt", async () => {
  const drive = new FalskDrive();
  const moln = new FalsktMoln();
  const vidStart: unknown[] = [];
  moln.vidStart = () => vidStart.push(drive.poster.get(NY_FIL_ID));

  await kor({ drive, moln });

  expect(vidStart).toEqual([
    {
      name: FILNAMN,
      mimeType: "audio/wav",
      parents: [OSORTERAT_ID],
      createdTime: "2027-01-10T07:50:00.000Z",
      modifiedTime: "2027-01-10T07:50:00.000Z",
      innehall: ljudfil("wav", { egen: TAGGARNA }),
      trashed: false,
    },
  ]);
});

test("bara röktestets egen fil läggs i papperskorgen, och inget raderas för gott", async () => {
  const drive = new FalskDrive();

  await kor({ drive });

  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  expect(drive.anropen.filter((anrop) => anrop.startsWith("DELETE"))).toEqual([]);
});

interface Avvikelsen {
  readonly namn: string;
  readonly uppgifter?: object;
  readonly sorteringen?: Sorteringen;
  readonly iakttaget: object;
  readonly fel: string;
}

const AVVIKELSERNA: readonly Avvikelsen[] = [
  {
    namn: "fel MD5",
    uppgifter: { md5Checksum: "0".repeat(32) },
    iakttaget: { md5Stammer: false },
    fel: "MD5 stämmer inte",
  },
  {
    namn: "ett nytt ändringsdatum",
    uppgifter: { modifiedTime: "2027-01-10T08:00:10.000Z" },
    iakttaget: { andringsdatumStammer: false },
    fel: "ändringsdatumet stämmer inte",
  },
  {
    namn: "en annan mapp i Sorterat",
    sorteringen: { mappId: HOUSE_ID },
    iakttaget: { mapp: null },
    fel: "filen ligger inte i Sorterat/House/Ture Turbot",
  },
  {
    namn: "Manuell hantering",
    sorteringen: { mappId: MANUELL_ID },
    iakttaget: { mapp: "Manuell hantering" },
    fel: "filen ligger inte i Sorterat/House/Ture Turbot",
  },
  {
    namn: "fel filnamn",
    sorteringen: { namn: FILNAMN },
    iakttaget: {},
    fel: "filnamnet stämmer inte",
  },
];

test.each(AVVIKELSERNA)(
  "$namn underkänner röktestet, och filen läggs ändå i papperskorgen",
  async ({ uppgifter = {}, sorteringen = {}, iakttaget, fel }) => {
    const drive = new FalskDrive();
    drive.falskaUppgifter = uppgifter;

    const resultatet = await kor({ drive, sorteringen });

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
    bevis: INGET_JOBB,
  },
  {
    atgard: "ladda upp",
    status: 403,
    steg: "ladda upp filen",
    iPapperskorgen: [],
    bevis: INGET_JOBB,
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

    const resultatet = await kor({ drive });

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

  expect(texterna(await kor({ drive }))).toEqual([
    expect.stringContaining("HTTP 500"),
    expect.stringContaining("HTTP 403"),
  ]);
});

test.each([
  { namn: "Osorterat", id: OSORTERAT_ID },
  { namn: "Sorterat", id: SORTERAT_ID },
])(
  "utan mappen $namn i roten laddas ingen fil upp och jobbet startas inte",
  async ({ namn, id }) => {
    const drive = new FalskDrive();
    const moln = new FalsktMoln();
    drive.poster.delete(id);

    const resultatet = await kor({ drive, moln });

    expect(texterna(resultatet)).toEqual([expect.stringContaining(`hitta mappen ${namn}`)]);
    expect(resultatet.bevis).toEqual(INGET_JOBB);
    expect(drive.poster.has(NY_FIL_ID)).toBe(false);
    expect(moln.anropen).toEqual([]);
  },
);

test("en mapp Osorterat i papperskorgen väljs inte", async () => {
  const drive = new FalskDrive();
  drive.poster.set(OSORTERAT_ID, mappIPapperskorgen("Osorterat"));

  const resultatet = await kor({ drive });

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

  const resultatet = await kor({ drive });

  expect(texterna(resultatet)).toEqual([
    'Röktestet fallerade i steget "läsa filen": inget läsbart svar från Drive',
  ]);
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  forvantaIngetHemligt(resultatet);
});
