// Felen som avslutar en provkörning med slutkod 1 (T075, R16 punkt 6, R20 punkt 3 och 5 och
// specs/002-sortering/contracts/jobbet.md, avsnittet Slutkoder).
import { expect, test } from "vitest";

import { Drivefel } from "../../../../src/sortering/tillampning/portar.ts";
import { DriveIMinnet, MAPPARNA } from "../../../hjalp/driveIMinnet.ts";
import {
  driveMed,
  korProvkorningen,
  ljudfilen,
  OSORTERAT,
  type Forutsattningar,
} from "../../../hjalp/provkorning.ts";
import { GENRER, INSTALLNINGAR, taggarna } from "../../../hjalp/sortering.ts";

/** Kontrollerar att körningen avbröts, med samma feltext i sammanställningen och driftposten. */
const kontrolleraAvbruten = (
  { slutkod, sammanstallningar, felposter }: Awaited<ReturnType<typeof korProvkorningen>>,
  anropet: object = {},
): void => {
  expect(slutkod).toBe(1);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ utfall: "avbruten", fel: expect.stringMatching(/\S/) as unknown }),
  ]);
  expect(felposter).toEqual([{ fel: sammanstallningar[0]?.fel, ...anropet }]);
};

const utanMappen = (saknad: string): DriveIMinnet =>
  new DriveIMinnet().medMapparna(MAPPARNA.filter((namn) => namn !== saknad));

test.each(["Osorterat", "Sorterat"])(
  "körningen avbryts när mappen %s saknas i enhetens rot",
  async (saknad) => {
    const drive = utanMappen(saknad).laggFil(ljudfilen("natt"));

    const korningen = await korProvkorningen({ drive });

    kontrolleraAvbruten(korningen);
    expect(korningen.rader).toEqual([]);
  },
);

test("en fil i roten med namnet Osorterat är inte mappen", async () => {
  const drive = utanMappen("Osorterat").laggFil(
    ljudfilen("fil", { namn: "Osorterat", foralder: "pahittad-enhet" }),
  );

  kontrolleraAvbruten(await korProvkorningen({ drive }));
});

test.each(MAPPARNA)("körningen avbryts när mappen %s finns två gånger i roten", async (namn) => {
  const drive = driveMed(ljudfilen("natt")).laggMapp("en-till", namn);

  const korningen = await korProvkorningen({ drive });

  kontrolleraAvbruten(korningen);
  expect(korningen.rader).toEqual([]);
});

test("två undermappar med samma namn i Osorterat avbryter inte körningen", async () => {
  const drive = driveMed()
    .laggMapp("ena", "Skivor", OSORTERAT)
    .laggMapp("andra", "Skivor", OSORTERAT);

  expect(await korProvkorningen({ drive })).toMatchObject({ slutkod: 0 });
});

test("körningen avbryts när Drive inte svarar på genomgången", async () => {
  const anropet = { anrop: "files.list", status: 503 };
  const drive = driveMed(ljudfilen("natt")).felVidAnrop(1, new Drivefel(anropet));

  kontrolleraAvbruten(await korProvkorningen({ drive }), anropet);
});

/** Två filer, där läsningen av den andra kastar felet. */
const felVidAndraFilen = (felet: Error): Forutsattningar => ({
  drive: driveMed(ljudfilen("a"), ljudfilen("b"), ljudfilen("c")),
  taggar: { a: taggarna({ titel: "a" }) },
  vidLasning: (id) => {
    if (id === "b") {
      throw felet;
    }
  },
});

test("raderna före ett fel från Drive finns kvar och inga fler filer tas", async () => {
  const anropet = { anrop: "files.get", status: 404 };

  const korningen = await korProvkorningen(felVidAndraFilen(new Drivefel(anropet)));

  kontrolleraAvbruten(korningen, anropet);
  expect(korningen.rader.map(({ filId }) => filId)).toEqual(["a"]);
  expect(korningen.lasta).toEqual(["a", "b"]);
  expect(korningen.sammanstallningar).toEqual([expect.objectContaining({ flyttade: 1 })]);
});

test("en avbruten körning har filerna till Manuell hantering som den hann med", async () => {
  const forutsattningarna = felVidAndraFilen(new Drivefel({ anrop: "files.get", status: 404 }));

  const korningen = await korProvkorningen({ ...forutsattningarna, taggar: { a: null } });

  expect(korningen.sammanstallningar).toEqual([
    expect.objectContaining({
      utfall: "avbruten",
      flyttade: 0,
      kvar: 2,
      manuell: [
        { filId: "a", namn: "a.mp3", skal: { typ: "otolkbar", text: "går inte att tolka" } },
      ],
    }),
  ]);
});

test("ett oväntat fel avbryter körningen utan att dess text, som kan ha filnamn, loggas", async () => {
  const korningen = await korProvkorningen(felVidAndraFilen(new Error("b.mp3 gick sönder")));

  kontrolleraAvbruten(korningen);
  expect(korningen.felposter[0]?.fel).not.toContain("b.mp3");
});

test.each([
  {
    fall: "underkänns",
    las: () => Promise.resolve({ genrer: { ...GENRER, genrer: [] }, installningar: INSTALLNINGAR }),
  },
  { fall: "inte går att läsa", las: () => Promise.reject(new Error("trasig JSON")) },
])("slutkoden är 1 och ingen fil behandlas när konfigurationen $fall", async ({ las }) => {
  const drive = driveMed(ljudfilen("natt"));

  const { slutkod, rader, sammanstallningar, felposter } = await korProvkorningen({
    drive,
    konfiguration: { las },
  });

  expect(slutkod).toBe(1);
  expect(rader).toEqual([]);
  expect(sammanstallningar).toEqual([]);
  expect(felposter).toEqual([{ fel: expect.stringMatching(/\S/) as unknown }]);
});
