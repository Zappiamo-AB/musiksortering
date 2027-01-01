// Drive-adapterns anrop för flytten mot ett falskt nät: läsningen precis före, den nya mappen och
// flytten i ett anrop (T077, FR-005a, FR-007 och R16 punkt 1, 2, 3, 4 och 7 i specs/002-sortering).
// Omförsöken prövas i drive.test.ts och driveomforsok.test.ts.
import type { drive_v3 } from "@googleapis/drive";
import { expect, test } from "vitest";

import { skapaDrive } from "../../../src/sortering/adaptrar/drive.ts";
import type { Drive } from "../../../src/sortering/tillampning/portar.ts";
import {
  DOKUMENTET,
  enDrivemiljo,
  FLYTTEN,
  kontrolleraDrivefelet,
  LJUDFILEN,
  TIDERNA_LASTA,
} from "../../hjalp/drivemiljo.ts";
import { DOKUMENTTYPEN, ENHETEN, MAPPTYPEN } from "../../hjalp/driveIMinnet.ts";
import { falten, FalsktDriveApi } from "../../hjalp/falsktDriveApi.ts";

/** Fälten i R16 punkt 7. */
const FALTEN = [
  "id",
  "name",
  "mimeType",
  "parents",
  "md5Checksum",
  "size",
  "createdTime",
  "modifiedTime",
  "trashed",
  "appProperties",
];

/** MD5 av platsens text i UTF-8 (R16 punkt 4), räknad med verktyget md5 utanför koden. */
const PLATSENS_HASH = "8c340953e67f092c69fb771483a43b6d";

const utanFaltet = (filen: object, faltet: string): object =>
  Object.fromEntries(Object.entries(filen).filter(([namn]) => namn !== faltet));

/** En fil som tjänsten inte har märkt. */
const OMARKT = utanFaltet(LJUDFILEN, "appProperties");

/** LJUDFILEN som den läses ur Drive. */
const LAST = {
  id: "fil-natt",
  namn: "natt.mp3",
  mimeTyp: "audio/mpeg",
  foralder: "mapp-osorterat",
  md5: "0123456789abcdef0123456789abcdef",
  storlek: 1000,
  markning: { plats: "pahittat-hashvarde" },
  ...TIDERNA_LASTA,
};

const enAdapter = (...filerna: readonly drive_v3.Schema$File[]) => {
  const api = new FalsktDriveApi(filerna);
  return { api, adaptern: skapaDrive(enDrivemiljo(api).miljon) };
};

/** Anropen utan fälten som de ber om, som prövas för sig. */
const anropen = (api: FalsktDriveApi) =>
  api.anropen.map(({ adress, metod, kropp }) => ({
    metod,
    sokvag: adress.pathname,
    fragan: utanFaltet(Object.fromEntries(adress.searchParams), "fields"),
    kropp,
  }));

test("adaptern har bara metoderna i porten Drive, och ingen som raderar eller skriver över", () => {
  expect(Object.keys(enAdapter().adaptern).sort()).toEqual([
    "flytta",
    "lasFil",
    "lasIntervall",
    "lista",
    "markaSomGenre",
    "skapaMapp",
  ]);
});

test("flytten är ett enda anrop med målmappen, namnet, märkningen och det gamla ändringsdatumet", async () => {
  const { api, adaptern } = enAdapter(OMARKT);

  await adaptern.flytta(FLYTTEN);

  expect(anropen(api)).toEqual([
    {
      metod: "PATCH",
      sokvag: "/drive/v3/files/fil-natt",
      fragan: {
        addParents: "mapp-house",
        removeParents: "mapp-osorterat",
        supportsAllDrives: "true",
      },
      kropp: {
        name: "Ture Turbot - Natt i Linköping.mp3",
        modifiedTime: "2014-06-01T12:00:00.000Z",
        appProperties: { plats: PLATSENS_HASH },
      },
    },
  ]);
});

test("flytten svarar med filens uppgifter efteråt, så att körningen kan kontrollera dem", async () => {
  const { adaptern } = enAdapter(OMARKT);

  expect(await adaptern.flytta(FLYTTEN)).toEqual({
    ...LAST,
    foralder: "mapp-house",
    namn: "Ture Turbot - Natt i Linköping.mp3",
    markning: { plats: PLATSENS_HASH },
  });
});

test("en flytt till en annan mapp än Sorterat sätter ingen märkning", async () => {
  const { api, adaptern } = enAdapter(OMARKT);

  const flyttad = await adaptern.flytta({
    id: "fil-natt",
    fran: "mapp-osorterat",
    till: "mapp-manuell",
    namn: "natt (2).mp3",
    andrad: TIDERNA_LASTA.andrad,
  });

  expect(anropen(api).map(({ kropp }) => kropp)).toEqual([
    { name: "natt (2).mp3", modifiedTime: "2014-06-01T12:00:00.000Z" },
  ]);
  expect(flyttad).toEqual({
    ...LAST,
    foralder: "mapp-manuell",
    namn: "natt (2).mp3",
    markning: {},
  });
});

test("ett Google-dokument flyttas och har ingen MD5 efteråt heller", async () => {
  const { adaptern } = enAdapter(DOKUMENTET);

  const flyttad = await adaptern.flytta({
    id: "dokument",
    fran: ENHETEN,
    till: "mapp-manuell",
    namn: "x.mp3",
    andrad: TIDERNA_LASTA.andrad,
  });

  expect(flyttad).toMatchObject({
    mimeTyp: DOKUMENTTYPEN,
    foralder: "mapp-manuell",
    md5: null,
    andrad: TIDERNA_LASTA.andrad,
  });
});

test("en fil som inte längre ligger i mappen ger ett Drivefel utan omförsök, och är orörd", async () => {
  const { api, adaptern } = enAdapter({ ...LJUDFILEN, parents: ["mapp-annan"] });
  const fore = api.filerna();

  const [utfallet] = await Promise.allSettled([adaptern.flytta(FLYTTEN)]);

  kontrolleraDrivefelet(utfallet, "files.update");
  expect(utfallet).toMatchObject({ reason: { status: 403 } });
  expect(api.anropen).toHaveLength(1);
  expect(api.filerna()).toEqual(fore);
});

test("läsningen precis före flytten ger filens uppgifter", async () => {
  const { api, adaptern } = enAdapter(LJUDFILEN);

  expect(await adaptern.lasFil("fil-natt")).toEqual(LAST);
  expect(anropen(api)).toEqual([
    {
      metod: "GET",
      sokvag: "/drive/v3/files/fil-natt",
      fragan: { supportsAllDrives: "true" },
      kropp: undefined,
    },
  ]);
});

// En fil i papperskorgen har kvar sin förälder i svaret, men ligger inte i Osorterat (R16 punkt 2).
test("läsningen av en fil i papperskorgen ger null", async () => {
  const { adaptern } = enAdapter({ ...LJUDFILEN, trashed: true });

  expect(await adaptern.lasFil("fil-natt")).toBeNull();
});

test("en ny mapp skapas i föräldern med ett id som hämtas först, och utan innehåll", async () => {
  const { api, adaptern } = enAdapter();

  const id = await adaptern.skapaMapp({ namn: "House", foralder: "mapp-sorterat" });

  expect(api.metoderna()).toEqual(["files.generateIds", "files.create"]);
  expect(anropen(api).slice(1)).toEqual([
    {
      metod: "POST",
      sokvag: "/drive/v3/files",
      fragan: { supportsAllDrives: "true" },
      kropp: { id, name: "House", mimeType: MAPPTYPEN, parents: ["mapp-sorterat"] },
    },
  ]);
  expect(api.filerna()).toEqual([
    expect.objectContaining({ id, name: "House", parents: ["mapp-sorterat"] }),
  ]);
});

const LASNINGEN = {
  anrop: "files.get",
  gor: (adaptern: Drive): Promise<unknown> => adaptern.lasFil("fil-natt"),
};
const MAPPEN_SKAPAS = {
  anrop: "files.create",
  gor: (adaptern: Drive): Promise<unknown> =>
    adaptern.skapaMapp({ namn: "House", foralder: "mapp-sorterat" }),
};
const FLYTTNINGEN = {
  anrop: "files.update",
  gor: (adaptern: Drive): Promise<unknown> => adaptern.flytta(FLYTTEN),
};

const MARKNINGEN = {
  anrop: "files.update",
  gor: (adaptern: Drive): Promise<unknown> => adaptern.markaSomGenre("fil-natt"),
};

test.each([LASNINGEN, MAPPEN_SKAPAS, FLYTTNINGEN, MARKNINGEN])(
  "$anrop ber bara om fälten i R16 punkt 7",
  async ({ gor }) => {
    const { api, adaptern } = enAdapter(LJUDFILEN);

    await gor(adaptern);

    // Ett hämtat id är inga uppgifter om en fil.
    const omFiler = api.anropen.filter(({ namn }) => namn !== "files.generateIds");
    const begarda = omFiler.flatMap(({ adress }) => falten(adress));
    expect(begarda).toContain("id");
    expect(begarda.filter((faltet) => !FALTEN.includes(faltet))).toEqual([]);
  },
);

test.each([LASNINGEN, FLYTTNINGEN])(
  "ett svar på $anrop utan filnamnet ger ett Drivefel med anropets namn",
  async ({ anrop, gor }) => {
    const { api, adaptern } = enAdapter(LJUDFILEN);
    api.storningar.push(() => Response.json(utanFaltet(LJUDFILEN, "name")));

    const [utfallet] = await Promise.allSettled([gor(adaptern)]);

    kontrolleraDrivefelet(utfallet, anrop);
  },
);
