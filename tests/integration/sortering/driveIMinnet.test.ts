// Drive i minnet (tests/hjalp/driveIMinnet.ts, T069) svarar som den delade enheten i R16, tabellen
// Kontrollerat i testmiljön. Annars bevisar testerna av körningen ingenting.
import { expect, test } from "vitest";

import { Drivefel } from "../../../src/sortering/tillampning/portar.ts";
import { DriveIMinnet, MAPPTYPEN, mappId } from "../../hjalp/driveIMinnet.ts";
import { FLYTTEN } from "../../hjalp/drivemiljo.ts";

const FLYTTEN_HAR = { ...FLYTTEN, fran: mappId("Osorterat"), till: mappId("Sorterat") };

const medFilen = (): DriveIMinnet =>
  new DriveIMinnet().medMapparna().laggFil({
    id: "fil-natt",
    namn: "natt.mp3",
    foralder: mappId("Osorterat"),
    innehall: Buffer.from("natt"),
  });

test("en flytt ändrar mappen, namnet och märkningen men varken innehållet eller tiderna", async () => {
  const drive = medFilen();
  const fore = await drive.lasFil("fil-natt");

  const flyttad = await drive.flytta(FLYTTEN_HAR);

  expect(flyttad).toEqual({
    ...fore,
    foralder: mappId("Sorterat"),
    namn: "Ture Turbot - Natt i Linköping.mp3",
    markning: { plats: "48078dd2196f29f0999af197048dddbc" },
  });
  expect(await drive.lasFil("fil-natt")).toEqual(flyttad);
  expect(drive.anropen).toEqual(["lasFil fil-natt", "flytta fil-natt", "lasFil fil-natt"]);
});

test("en ny mapp finns i listningen med det id som skapandet gav", async () => {
  const drive = medFilen();

  const id = await drive.skapaMapp({ namn: "House", foralder: mappId("Sorterat") });

  expect(await drive.lista()).toContainEqual(
    expect.objectContaining({
      id,
      namn: "House",
      foralder: mappId("Sorterat"),
      mimeTyp: MAPPTYPEN,
    }),
  );
});

test.each([
  {
    fall: "en flytt från fel mapp",
    flytten: { ...FLYTTEN_HAR, fran: mappId("Dubbletter") },
    status: 403,
  },
  {
    fall: "en flytt av en fil som saknas",
    flytten: { ...FLYTTEN_HAR, id: "saknas" },
    status: 404,
  },
])("$fall ger ett Drivefel och ändrar inget", async ({ flytten, status }) => {
  const drive = medFilen();
  const fore = drive.ogonblicksbild();

  await expect(drive.flytta(flytten)).rejects.toMatchObject({ anrop: "files.update", status });
  expect(drive.ogonblicksbild()).toEqual(fore);
});

test("en fil i papperskorgen läses som null och är inte med i listningen", async () => {
  const drive = medFilen();

  drive.slang("fil-natt");

  expect(await drive.lasFil("fil-natt")).toBeNull();
  expect((await drive.lista()).map(({ id }) => id)).not.toContain("fil-natt");
});

test("ett fel efter en flytt kastas en gång, när filen redan är flyttad", async () => {
  const felet = new Drivefel({ anrop: "files.update" });
  const drive = medFilen().efterAnrop("flytta fil-natt", () => {
    throw felet;
  });

  await expect(drive.flytta(FLYTTEN_HAR)).rejects.toBe(felet);
  expect(await drive.lasFil("fil-natt")).toMatchObject({ foralder: mappId("Sorterat") });
  await expect(drive.flytta({ ...FLYTTEN_HAR, fran: mappId("Sorterat") })).resolves.toMatchObject({
    id: "fil-natt",
  });
});

test("felet vid ett valt anrop kastas innan flytten har ändrat något", async () => {
  const felet = new Drivefel({ anrop: "files.update", status: 503 });
  const drive = medFilen().felVidAnrop(1, felet);
  const fore = drive.ogonblicksbild();

  await expect(drive.flytta(FLYTTEN_HAR)).rejects.toBe(felet);
  expect(drive.ogonblicksbild()).toEqual(fore);
});
