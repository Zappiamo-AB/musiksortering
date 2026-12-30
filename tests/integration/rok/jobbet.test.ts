// Röktestets steg med jobbet mot en falsk Cloud Run och en falsk Cloud Logging, utan nät: körningen,
// omkörningarna, posterna, tidsgränserna och det som syns publikt (specs/002-sortering/research/R24,
// punkt 8 och 12, och specs/001-arbetssatt/research/R23, punkt 1, 6 och 7).
import { expect, test } from "vitest";

import { FalskDrive, MANUELL_ID, NY_FIL_ID, SVARSTEXT } from "../../hjalp/falskDrive.ts";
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
const INTE_LASTA = { ...UNDERKANT, driftposter: null, revisionsrad: null };
/** Filen läses inte när körningen misslyckades eller inte blev klar. */
const OLAST = { ...INTE_LASTA, mapp: null, md5Stammer: null, andringsdatumStammer: null };
const INTE_KLART = { ...OLAST, jobb: null };
const MISSLYCKAD = { ...OLAST, jobb: "misslyckad" };
/** Filen ligger kvar i Osorterat efter den sista körningen, som inte har någon revisionsrad. */
const KVAR = { ...UNDERKANT, mapp: "Osorterat", revisionsrad: false };
const INTE_FLYTTAD =
  'Röktestet fallerade i steget "kontrollera platsen": filen ligger inte i Sorterat/House/Ture Turbot';
const KORNINGEN_LYCKADES_INTE =
  'Röktestet fallerade i steget "köra jobbet": körningen lyckades inte';
const INTE_KLAR_I_TID = 'Röktestet fallerade i steget "köra jobbet": körningen var inte klar i tid';
const POSTER_SAKNAS =
  'Röktestet fallerade i steget "läsa posterna": start och slut med slutkod 0 fanns inte i tid';
const RADEN_SAKNAS =
  'Röktestet fallerade i steget "läsa posterna": rätt revisionsrad fanns inte i tid';
/**
 * Tre anrop till Drive går före jobbet: de två mapparna och uppladdningen. Efter en körning läses
 * filen, och när den är flyttad också de tre mapparna i sökvägen.
 */
const LANGSAM_DRIVE = 14_000;
/** Väntan mellan uppladdningen och den första körningen (R24 punkt 12). */
const FORE_FORSTA_KORNINGEN = 60_000;

const molnMed = (egenskaperna: Partial<FalsktMoln>): FalsktMoln =>
  Object.assign(new FalsktMoln(), egenskaperna);

test("jobbet körs en gång, och beviset har dess utfall och att posterna fanns", async () => {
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

test.each([
  { namn: "när Drive svarar direkt", driveTar: 0, starten: 60_000 },
  {
    namn: "när uppladdningen är klar efter 42 sekunder",
    driveTar: LANGSAM_DRIVE,
    starten: 102_000,
  },
])(
  "den första körningen startar 60 sekunder efter uppladdningen $namn",
  async ({ driveTar, starten }) => {
    const moln = new FalsktMoln();

    const resultatet = await kor({ drive: new FalskDrive(), moln, driveTar });

    expect(texterna(resultatet)).toEqual([]);
    expect(moln.starterna()).toEqual([starten]);
  },
);

test("en misslyckad körning underkänner röktestet direkt, och filen läggs ändå i papperskorgen", async () => {
  const drive = new FalskDrive();

  const moln = molnMed({ lyckas: false });

  const resultatet = await kor({ drive, moln, sorteringen: { missar: 3 } });

  expect(texterna(resultatet)).toEqual([KORNINGEN_LYCKADES_INTE]);
  expect(resultatet.bevis).toEqual(MISSLYCKAD);
  expect(moln.starterna()).toEqual([FORE_FORSTA_KORNINGEN]);
  expect(moln.anropen).not.toContain("läs loggen");
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  forvantaIngetHemligt(resultatet);
});

test.each([
  { missar: 1, starterna: [60_000, 100_000] },
  { missar: 2, starterna: [60_000, 100_000, 140_000] },
])(
  "en fil som ligger kvar efter $missar lyckade körningar sorteras av nästa, 30 sekunder senare",
  async ({ missar, starterna }) => {
    const drive = new FalskDrive();
    const moln = molnMed({ korningenTar: 10_000 });

    const resultatet = await kor({ drive, moln, sorteringen: { missar } });

    expect(texterna(resultatet)).toEqual([]);
    expect(resultatet.bevis).toEqual(GODKANT);
    expect(moln.starterna()).toEqual(starterna);
    expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
    forvantaIngetHemligt(resultatet);
  },
);

test("en fil som ligger kvar efter tre körningar underkänner röktestet utan en fjärde", async () => {
  const drive = new FalskDrive();
  const moln = new FalsktMoln();

  const resultatet = await kor({ drive, moln, sorteringen: { missar: 3 } });

  expect(texterna(resultatet)).toEqual([INTE_FLYTTAD, RADEN_SAKNAS]);
  expect(resultatet.bevis).toEqual(KVAR);
  expect(moln.starterna()).toHaveLength(3);
  expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  forvantaIngetHemligt(resultatet);
});

test("en andra körning som misslyckas underkänner röktestet utan en tredje", async () => {
  const moln = new FalsktMoln();
  moln.vidStart = () => {
    moln.lyckas = moln.starterna().length === 0;
  };

  const resultatet = await kor({ drive: new FalskDrive(), moln, sorteringen: { missar: 3 } });

  expect(texterna(resultatet)).toEqual([KORNINGEN_LYCKADES_INTE]);
  expect(resultatet.bevis).toEqual(MISSLYCKAD);
  expect(moln.starterna()).toHaveLength(2);
});

test("en fil som har lämnat Osorterat startar inte jobbet igen, fast den ligger fel", async () => {
  const moln = new FalsktMoln();

  await kor({ drive: new FalskDrive(), moln, sorteringen: { mappId: MANUELL_ID } });

  expect(moln.starterna()).toHaveLength(1);
});

// Den tredje körningen startar 130 sekunder efter testets start, utöver tiden för de två första
// körningarna: tre anrop på 2 sekunder, väntan på 60 sekunder och sedan två gånger ett anrop på
// 2 sekunder och en väntan på 30 sekunder. När en körning tar 30 sekunder blir det efter 190 sekunder,
// och 80 sekunder återstår då av väntan, som tar slut efter 270 sekunder.
test.each([
  { namn: "80 sekunder återstår av väntan", korningenTar: 30_000, antal: 3 },
  { namn: "mindre än 80 sekunder återstår av väntan", korningenTar: 32_000, antal: 2 },
])("när $namn blir det $antal körningar", async ({ korningenTar, antal }) => {
  const moln = molnMed({ korningenTar });

  await kor({
    drive: new FalskDrive(),
    moln,
    driveTar: 2_000,
    sorteringen: { missar: 3 },
  });

  expect(moln.starterna()).toHaveLength(antal);
});

test.each([
  { namn: "bara påbörjad", raden: { status: "paborjad" } },
  { namn: "för en annan händelse", raden: { handelse: "manuell" } },
  { namn: "med fel namn före", raden: { namnFore: "annan.wav" } },
  { namn: "med fel namn efter", raden: { namnEfter: "annan.wav" } },
  { namn: "med fel mapp före", raden: { mappFore: "Dubbletter" } },
  { namn: "med fel mapp efter", raden: { mappEfter: "Sorterat/House" } },
  { namn: "med fel taggar", raden: { taggar: { genre: "Disco", artist: null, titel: null } } },
  { namn: "från en provkörning", raden: { prov: true } },
])("en revisionsrad $namn underkänner röktestet", async ({ raden }) => {
  const drive = new FalskDrive();

  const resultatet = await kor({ drive, sorteringen: { raden } });

  expect(texterna(resultatet)).toEqual([RADEN_SAKNAS]);
  expect(resultatet.bevis).toEqual({ ...UNDERKANT, revisionsrad: false });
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
    expect(resultatet.bevis).toEqual({ ...UNDERKANT, driftposter: false });
    const vantanPaPosterna = moln.klocka.gangen() - FORE_FORSTA_KORNINGEN;
    expect(vantanPaPosterna).toBeGreaterThan(15_000);
    expect(vantanPaPosterna).toBeLessThanOrEqual(20_000);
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
  readonly missar: number;
  /** Väntan avbryts senast då, i millisekunder från testets start. */
  readonly senast: number;
  readonly fel: readonly string[];
  readonly bevis: object;
}

const LANGSAMMA: readonly Langsamt[] = [
  {
    namn: "en körning som inte blir klar avbryts efter högst 60 sekunder",
    driveTar: 0,
    korningenTar: 600_000,
    missar: 0,
    senast: FORE_FORSTA_KORNINGEN + 60_000,
    fel: [INTE_KLAR_I_TID],
    bevis: INTE_KLART,
  },
  {
    namn: "väntan på posterna avbryts 270 sekunder efter testets start när Drive är långsam",
    driveTar: LANGSAM_DRIVE,
    korningenTar: 28_000,
    missar: 1,
    senast: 270_000,
    fel: [POSTER_SAKNAS, RADEN_SAKNAS],
    bevis: { ...UNDERKANT, driftposter: false, revisionsrad: false },
  },
  {
    namn: "läsningen av platsen avbryts 270 sekunder efter testets start när Drive är långsam",
    driveTar: LANGSAM_DRIVE,
    korningenTar: 36_000,
    missar: 1,
    senast: 270_000,
    fel: [
      'Röktestet fallerade i steget "läsa filens mapp": inget läsbart svar från Drive',
      'Röktestet fallerade i steget "läsa posterna": inget läsbart svar från Cloud Logging',
    ],
    bevis: { ...OLAST, jobb: "lyckad" },
  },
];

test.each(LANGSAMMA)("$namn, och filen läggs i papperskorgen", async (fallet) => {
  const { driveTar, korningenTar, missar, senast, fel, bevis } = fallet;
  const drive = new FalskDrive();
  const moln = molnMed({ korningenTar, posternaDrojer: 600_000 });

  const resultatet = await kor({ drive, moln, driveTar, sorteringen: { missar } });

  const stadningenBorjade = moln.klocka.gangen() - driveTar;
  expect(texterna(resultatet)).toEqual(fel);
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
  { atgard: "läs loggen", steg: "läsa posterna", tjanst: "Cloud Logging", bevis: INTE_LASTA },
];

test.each(ATGARDERNA)(
  "ett fel från $tjanst i åtgärden $atgard efter väntan visar bara steget och HTTP-statusen, och filen läggs i papperskorgen",
  async ({ atgard, steg, bevis }) => {
    const drive = new FalskDrive();
    const moln = new FalsktMoln();
    moln.storningar.set(atgard, molnfel(403));

    const resultatet = await kor({ drive, moln });

    expect(texterna(resultatet)).toEqual([`Röktestet fallerade i steget "${steg}": HTTP 403`]);
    expect(resultatet.bevis).toEqual(bevis);
    expect(moln.klocka.gangen()).toBeGreaterThanOrEqual(FORE_FORSTA_KORNINGEN);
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
  "ett uteblivet svar från $tjanst i åtgärden $atgard avbryts inom 270 sekunder, och filen läggs i papperskorgen",
  async ({ atgard, steg, tjanst }) => {
    const drive = new FalskDrive();
    const moln = molnMed({ korningenTar: 25_000 });
    moln.hanger.add(atgard);

    const resultatet = await kor({ drive, moln, driveTar: LANGSAM_DRIVE });

    expect(texterna(resultatet)).toEqual([
      `Röktestet fallerade i steget "${steg}": inget läsbart svar från ${tjanst}`,
    ]);
    expect(moln.klocka.gangen() - LANGSAM_DRIVE).toBeLessThanOrEqual(270_000);
    expect(drive.papperskorgen()).toEqual([NY_FIL_ID]);
  },
);
