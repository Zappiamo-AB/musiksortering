// Märkningen av en mapp som en skapad genre, mot ett falskt nät (T219, FR-016a och R26 punkt 5 i
// specs/002-sortering).
import { expect, test } from "vitest";

import { skapaDrive } from "../../../src/sortering/adaptrar/drive.ts";
import { enDrivemiljo, kontrolleraDrivefelet, MAPPEN } from "../../hjalp/drivemiljo.ts";
import { MAPPTYPEN } from "../../hjalp/driveIMinnet.ts";
import { drivesvar, FalsktDriveApi } from "../../hjalp/falsktDriveApi.ts";

const ORKESTER = { ...MAPPEN, id: "mapp-orkester", name: "Orkester", parents: ["mapp-house"] };

const enAdapter = () => {
  const api = new FalsktDriveApi([ORKESTER]);
  return { api, adaptern: skapaDrive(enDrivemiljo(api).miljon) };
};

test("en ny genremapp skapas med märkningen i samma anrop", async () => {
  const { api, adaptern } = enAdapter();

  const id = await adaptern.skapaMapp({
    namn: "Stråkar",
    foralder: "mapp-house",
    skapadGenre: true,
  });

  expect(api.metoderna()).toEqual(["files.generateIds", "files.create"]);
  expect(api.anropen.at(-1)?.kropp).toEqual({
    id,
    name: "Stråkar",
    mimeType: MAPPTYPEN,
    parents: ["mapp-house"],
    appProperties: { genre: "skapad" },
  });
});

test("en mapp som finns märks i ett enda anrop som inte ändrar något annat", async () => {
  const { api, adaptern } = enAdapter();

  await adaptern.markaSomGenre("mapp-orkester");

  expect(
    api.anropen.map(({ namn, adress, kropp }) => ({
      namn,
      sokvag: adress.pathname,
      delade: adress.searchParams.get("supportsAllDrives"),
      kropp,
    })),
  ).toEqual([
    {
      namn: "files.update",
      sokvag: "/drive/v3/files/mapp-orkester",
      delade: "true",
      kropp: { appProperties: { genre: "skapad" } },
    },
  ]);
});

test("märkningen syns i nästa listning", async () => {
  const { adaptern } = enAdapter();

  await adaptern.markaSomGenre("mapp-orkester");

  expect(await adaptern.lista()).toEqual([
    expect.objectContaining({ id: "mapp-orkester", markning: { genre: "skapad" } }),
  ]);
});

test("märkningen görs om när Drive svarar med ett tillfälligt fel", async () => {
  const { api, adaptern } = enAdapter();
  api.storningarPerMetod.set("files.update", [drivesvar(503)]);

  await adaptern.markaSomGenre("mapp-orkester");

  expect(api.metoderna()).toEqual(["files.update", "files.update"]);
  expect(api.filerna()).toEqual([
    expect.objectContaining({ id: "mapp-orkester", appProperties: { genre: "skapad" } }),
  ]);
});

test("en mapp som inte finns ger ett Drivefel som går att logga", async () => {
  const { adaptern } = enAdapter();

  const [utfallet] = await Promise.allSettled([adaptern.markaSomGenre("saknas")]);

  kontrolleraDrivefelet(utfallet, "files.update");
});
