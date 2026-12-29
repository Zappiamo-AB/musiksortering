// Drive-adapterns läsning mot ett falskt nät: listningen, fälten, byteintervallen och omförsöken
// (T077, FR-007, R15 punkt 6 och R16 punkt 3, 6 och 7 i specs/002-sortering).
import { expect, test } from "vitest";

import { skapaDriveLasbar } from "../../../src/sortering/adaptrar/drive.ts";
import { Drivefel } from "../../../src/sortering/tillampning/portar.ts";
import { DOKUMENTTYPEN, ENHETEN, MAPPTYPEN } from "../../hjalp/driveIMinnet.ts";
import {
  drivesvar,
  falten,
  FalsktDriveApi,
  ingetSvar,
  SVARSTEXT,
  type Storning,
} from "../../hjalp/falsktDriveApi.ts";

const TIDERNA = {
  createdTime: "2027-01-09T12:00:00.000Z",
  modifiedTime: "2014-06-01T12:00:00.000Z",
};
const TIDERNA_LASTA = {
  skapad: new Date("2027-01-09T12:00:00Z"),
  andrad: new Date("2014-06-01T12:00:00Z"),
};

const LJUDFILEN = {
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
const MAPPEN = {
  id: "mapp-osorterat",
  name: "Osorterat",
  mimeType: MAPPTYPEN,
  parents: [ENHETEN],
  trashed: false,
  ...TIDERNA,
};
const DOKUMENTET = { ...MAPPEN, id: "dokument", name: "x.mp3", mimeType: DOKUMENTTYPEN };
const SLANGD = { ...LJUDFILEN, id: "slangd", trashed: true };

const INNEHALLET = Buffer.from("0123456789");

/** Adaptern mot det falska nätet, med väntan och omförsöken antecknade i stället för utförda. */
const enAdapter = (api: FalsktDriveApi) => {
  const vantat: number[] = [];
  const omforsoken: object[] = [];
  const adaptern = skapaDriveLasbar({
    enhet: ENHETEN,
    klient: api.klient(),
    vanta: (millisekunder) => {
      vantat.push(millisekunder);
      return Promise.resolve();
    },
    driftlogg: {
      omforsok: (posten) => {
        omforsoken.push(posten);
      },
    },
  });
  return { adaptern, vantat, omforsoken };
};

type Adaptern = ReturnType<typeof enAdapter>["adaptern"];

/** Texterna som ett fel aldrig får ha: id, filnamn, adress och svarets text. */
const HEMLIGT = [ENHETEN, "fil-natt", "natt.mp3", "googleapis", SVARSTEXT];

/** Kontrollerar att anropet slutade med ett Drivefel som går att logga. */
const kontrolleraDrivefelet = (utfallet: PromiseSettledResult<unknown>, anrop: string): void => {
  const felet: unknown = utfallet.status === "rejected" ? utfallet.reason : undefined;
  expect(felet).toBeInstanceOf(Drivefel);
  expect(felet).toMatchObject({ anrop });
  expect(HEMLIGT.filter((texten) => String(felet).includes(texten))).toEqual([]);
};

/** Adapterns två anrop, med namnen på metoderna i Drives API. */
const ANROPEN = [
  { anrop: "files.list", gor: (adaptern: Adaptern): Promise<unknown> => adaptern.lista() },
  {
    anrop: "files.get",
    gor: (adaptern: Adaptern): Promise<unknown> => adaptern.lasIntervall("fil-natt", 0, 3),
  },
];

/** Kör anropet när de första svaren är störningen. */
const korStord = async (gor: (adaptern: Adaptern) => Promise<unknown>, storningar: Storning[]) => {
  const api = new FalsktDriveApi([LJUDFILEN], INNEHALLET);
  api.storningar.push(...storningar);
  const { adaptern, vantat, omforsoken } = enAdapter(api);
  const [utfallet] = await Promise.allSettled([gor(adaptern)]);
  return { utfallet, vantat, omforsoken, antal: api.anropen.length };
};

test("den läsbara adaptern har bara metoder som läser", () => {
  const { adaptern } = enAdapter(new FalsktDriveApi());

  expect(Object.keys(adaptern).sort()).toEqual(["lasIntervall", "lista"]);
});

test("listningen ger filer, mappar och dokument med fälten i Musikfil och inga andra", async () => {
  const { adaptern } = enAdapter(new FalsktDriveApi([LJUDFILEN, MAPPEN, DOKUMENTET]));

  expect(await adaptern.lista()).toEqual([
    {
      id: "fil-natt",
      namn: "natt.mp3",
      mimeTyp: "audio/mpeg",
      foralder: "mapp-osorterat",
      md5: "0123456789abcdef0123456789abcdef",
      storlek: 1000,
      markning: { plats: "pahittat-hashvarde" },
      ...TIDERNA_LASTA,
    },
    {
      id: "mapp-osorterat",
      namn: "Osorterat",
      mimeTyp: MAPPTYPEN,
      foralder: ENHETEN,
      md5: null,
      storlek: 0,
      markning: {},
      ...TIDERNA_LASTA,
    },
    {
      id: "dokument",
      namn: "x.mp3",
      mimeTyp: DOKUMENTTYPEN,
      foralder: ENHETEN,
      md5: null,
      storlek: 0,
      markning: {},
      ...TIDERNA_LASTA,
    },
  ]);
});

test("listningen ber bara om fälten i R16 punkt 7", async () => {
  const api = new FalsktDriveApi([LJUDFILEN]);

  await enAdapter(api).adaptern.lista();

  expect(api.anropen.map(({ adress }) => falten(adress).sort())).toEqual([
    [
      "appProperties",
      "createdTime",
      "id",
      "md5Checksum",
      "mimeType",
      "modifiedTime",
      "name",
      "parents",
      "size",
      "trashed",
    ],
  ]);
});

test("listningen läser alla sidor, med 1 000 filer per sida", async () => {
  const filerna = ["a", "b", "c", "d", "e"].map((id) => ({ ...LJUDFILEN, id }));
  const api = new FalsktDriveApi(filerna);
  api.sidan = 2;

  const listan = await enAdapter(api).adaptern.lista();

  expect(listan.map(({ id }) => id)).toEqual(["a", "b", "c", "d", "e"]);
  expect(api.anropen.map(({ adress }) => adress.searchParams.get("pageSize"))).toEqual([
    "1000",
    "1000",
    "1000",
  ]);
});

test("det som ligger i papperskorgen är inte med i listningen", async () => {
  const { adaptern } = enAdapter(new FalsktDriveApi([SLANGD, LJUDFILEN]));

  expect((await adaptern.lista()).map(({ id }) => id)).toEqual(["fil-natt"]);
});

test("bara det begärda byteintervallet hämtas, med första och sista byten inräknade", async () => {
  const api = new FalsktDriveApi([LJUDFILEN], INNEHALLET);

  const byten = await enAdapter(api).adaptern.lasIntervall("fil-natt", 2, 5);

  expect(byten).toBeInstanceOf(Uint8Array);
  expect(Buffer.from(byten).toString()).toBe("2345");
  expect(
    api.anropen.map(({ adress, metod, intervall }) => [metod, adress.pathname, intervall]),
  ).toEqual([["GET", "/drive/v3/files/fil-natt", "bytes=2-5"]]);
});

const GORS_OM = [
  { fall: "429", storning: drivesvar(429), status: 429 },
  { fall: "403 rateLimitExceeded", storning: drivesvar(403, "rateLimitExceeded"), status: 403 },
  {
    fall: "403 userRateLimitExceeded",
    storning: drivesvar(403, "userRateLimitExceeded"),
    status: 403,
  },
  { fall: "500", storning: drivesvar(500), status: 500 },
  { fall: "503", storning: drivesvar(503), status: 503 },
  // Kontraktet för driftposterna: `status` finns bara när det finns ett svar.
  { fall: "inget svar alls", storning: ingetSvar, status: undefined },
];

const medBadaAnropen = <Fallet extends object>(fallen: readonly Fallet[]) =>
  ANROPEN.flatMap((anropet) => fallen.map((fallet) => ({ ...anropet, ...fallet })));

test.each(medBadaAnropen(GORS_OM))(
  "$anrop görs om efter $fall",
  async ({ anrop, gor, storning, status }) => {
    const { utfallet, omforsoken, antal } = await korStord(gor, [storning]);

    expect(utfallet).toMatchObject({ status: "fulfilled" });
    expect(antal).toBe(2);
    expect(omforsoken).toEqual([{ anrop, status, forsok: 1 }]);
  },
);

test.each(ANROPEN)(
  "$anrop ger upp efter 6 omförsök med väntan 1, 2, 4, 8, 16 och 32 sekunder plus högst en",
  async ({ anrop, gor }) => {
    const storningar = Array<Storning>(7).fill(drivesvar(503));

    const { utfallet, vantat, omforsoken, antal } = await korStord(gor, storningar);

    expect(antal).toBe(7);
    expect(vantat).toHaveLength(6);
    [1_000, 2_000, 4_000, 8_000, 16_000, 32_000].forEach((minst, index) => {
      expect(vantat[index]).toBeGreaterThanOrEqual(minst);
      expect(vantat[index]).toBeLessThanOrEqual(minst + 1_000);
    });
    expect(omforsoken).toEqual(
      [1, 2, 3, 4, 5, 6].map((forsok) => ({ anrop, status: 503, forsok })),
    );
    expect(utfallet).toMatchObject({ status: "rejected", reason: { anrop, status: 503 } });
  },
);

const GORS_INTE_OM = [
  { fall: "400", storning: drivesvar(400), status: 400 },
  { fall: "404", storning: drivesvar(404, "notFound"), status: 404 },
  {
    fall: "403 av ett annat skäl",
    storning: drivesvar(403, "insufficientFilePermissions"),
    status: 403,
  },
];

test.each(medBadaAnropen(GORS_INTE_OM))(
  "$anrop görs inte om efter $fall",
  async ({ anrop, gor, storning, status }) => {
    const { utfallet, vantat, omforsoken, antal } = await korStord(gor, [storning]);

    expect(antal).toBe(1);
    expect(vantat).toEqual([]);
    expect(omforsoken).toEqual([]);
    expect(utfallet).toMatchObject({ status: "rejected", reason: { anrop, status } });
  },
);

test.each(ANROPEN)(
  "felet från $anrop har varken id, adress eller svarets text",
  async ({ anrop, gor }) => {
    const { utfallet } = await korStord(gor, [drivesvar(404)]);

    kontrolleraDrivefelet(utfallet, anrop);
  },
);

/** De två första av de fyra byte som `lasIntervall("fil-natt", 0, 3)` ber om. */
const avkortat: Storning = () => new Response("01", { status: 206 });

const lasFyraByte = (adaptern: Adaptern): Promise<unknown> =>
  adaptern.lasIntervall("fil-natt", 0, 3);

test("ett avkortat svar på ett byteintervall görs om", async () => {
  const { utfallet, omforsoken, antal } = await korStord(lasFyraByte, [avkortat]);

  expect(utfallet).toEqual({ status: "fulfilled", value: new Uint8Array(Buffer.from("0123")) });
  expect(antal).toBe(2);
  expect(omforsoken).toEqual([{ anrop: "files.get", forsok: 1 }]);
});

test("svar som fortsätter att vara avkortade ger ett Drivefel efter 6 omförsök", async () => {
  const { utfallet, antal } = await korStord(lasFyraByte, Array<Storning>(7).fill(avkortat));

  expect(antal).toBe(7);
  kontrolleraDrivefelet(utfallet, "files.get");
});

test.each(["id", "name", "mimeType", "createdTime", "modifiedTime"])(
  "en fil utan fältet %s i listningen ger ett Drivefel utan id och filnamn",
  async (faltet) => {
    const filen = Object.fromEntries(Object.entries(LJUDFILEN).filter(([namn]) => namn !== faltet));
    const { adaptern } = enAdapter(new FalsktDriveApi([filen]));

    const [utfallet] = await Promise.allSettled([adaptern.lista()]);

    kontrolleraDrivefelet(utfallet, "files.list");
  },
);
