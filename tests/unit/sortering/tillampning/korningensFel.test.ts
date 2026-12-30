// Felen som avslutar en körning med slutkod 1, och kontrollen efter flytten (T075, FR-005, FR-005a,
// R15 punkt 4, R16 punkt 2 och 6, R20 punkt 3 och 5 och specs/002-sortering/contracts/jobbet.md,
// avsnittet Slutkoder).
import { expect, test } from "vitest";

import type { Musikfil } from "../../../../src/sortering/doman/musikfil.ts";
import { Drivefel, Korningsfel, type Flytt } from "../../../../src/sortering/tillampning/portar.ts";
import { DriveIMinnet, MAPPARNA, mappId } from "../../../hjalp/driveIMinnet.ts";
import { korSorteringen } from "../../../hjalp/korning.ts";
import { driveMed, ljudfilen, OSORTERAT } from "../../../hjalp/provkorning.ts";
import { GENRER, INSTALLNINGAR, taggarna } from "../../../hjalp/sortering.ts";

/** Kontrollerar att körningen avbröts, med samma feltext i sammanställningen och driftposten. */
const kontrolleraAvbruten = (
  { slutkod, sammanstallningar, felposter }: Awaited<ReturnType<typeof korSorteringen>>,
  anropet: object = {},
): void => {
  expect(slutkod).toBe(1);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ utfall: "avbruten", fel: expect.stringMatching(/\S/) as unknown }),
  ]);
  expect(felposter).toEqual([{ fel: sammanstallningar[0]?.fel, ...anropet }]);
};

const treFiler = (): DriveIMinnet => driveMed(ljudfilen("a"), ljudfilen("b"), ljudfilen("c"));

const TITLAR = { a: taggarna({ titel: "a" }), b: taggarna({ titel: "b" }) };

test("ett fel vid en flytt avbryter körningen, och det som hann flyttas är klart", async () => {
  const anropet = { anrop: "files.update", status: 503 };
  const drive = treFiler().foreAnrop("flytta b", () => {
    throw new Drivefel(anropet);
  });

  const korningen = await korSorteringen({ drive, taggar: TITLAR });

  kontrolleraAvbruten(korningen, anropet);
  expect(korningen.rader.map(({ filId, status }) => [filId, status])).toEqual([
    ["a", "paborjad"],
    ["a", "klar"],
    ["b", "paborjad"],
  ]);
  expect(korningen.sammanstallningar).toEqual([expect.objectContaining({ flyttade: 1, kvar: 2 })]);
  expect(drive.filerna().map(({ sokvag }) => sokvag)).toEqual([
    "Osorterat/b.mp3",
    "Osorterat/c.mp3",
    "Sorterat/House/Ture Turbot/Ture Turbot - a.mp3",
  ]);
});

test.each([
  { vad: "listningen", vid: "lista", anrop: "files.list" },
  { vad: "läsningen före flytten", vid: "lasFil a", anrop: "files.get" },
  { vad: "en ny mapp", vid: "skapaMapp House", anrop: "files.create" },
])("ett fel vid $vad avbryter körningen, och ingen fil flyttas", async ({ vid, anrop }) => {
  const drive = treFiler().foreAnrop(vid, () => {
    throw new Drivefel({ anrop, status: 503 });
  });
  const fore = drive.filerna();

  kontrolleraAvbruten(await korSorteringen({ drive }), { anrop, status: 503 });
  expect(drive.filerna()).toEqual(fore);
});

test("ett oväntat fel avbryter körningen utan att dess text, som kan ha filnamn, loggas", async () => {
  const drive = treFiler().foreAnrop("flytta a", () => {
    throw new Error("a.mp3 gick sönder");
  });

  const korningen = await korSorteringen({ drive });

  kontrolleraAvbruten(korningen);
  expect(korningen.felposter[0]?.fel).not.toContain("a.mp3");
});

/** En Drive vars svar på en flytt avviker från det som körningen bad om. */
class AvvikandeDrive extends DriveIMinnet {
  readonly #avvikelsen: Partial<Musikfil>;

  constructor(avvikelsen: Partial<Musikfil>) {
    super();
    this.#avvikelsen = avvikelsen;
  }

  override async flytta(flytten: Flytt): Promise<Musikfil> {
    return { ...(await super.flytta(flytten)), ...this.#avvikelsen };
  }
}

test.each<{ readonly vad: string; readonly avvikelsen: Partial<Musikfil> }>([
  { vad: "mappen", avvikelsen: { foralder: mappId("Dubbletter") } },
  { vad: "namnet", avvikelsen: { namn: "natt.mp3" } },
  { vad: "MD5", avvikelsen: { md5: "00000000000000000000000000000000" } },
  { vad: "en MD5 som saknas", avvikelsen: { md5: null } },
  { vad: "ändringsdatumet", avvikelsen: { andrad: new Date("2027-01-10T08:00:00Z") } },
])(
  "avviker $vad efter flytten avbryts körningen, utan raden klar och utan fler flyttar",
  async ({ avvikelsen }) => {
    const drive = new AvvikandeDrive(avvikelsen)
      .medMapparna()
      .laggFil(ljudfilen("natt"))
      .laggFil(ljudfilen("nasta"));

    const korningen = await korSorteringen({
      drive,
      taggar: { nasta: taggarna({ titel: "Kväll" }) },
    });

    // "nasta" kommer först, eftersom filerna skapades samtidigt och id:t då avgör.
    kontrolleraAvbruten(korningen);
    expect(korningen.rader.map(({ filId, status }) => [filId, status])).toEqual([
      ["nasta", "paborjad"],
    ]);
    expect(korningen.felposter[0]?.fel).not.toMatch(/mp3/);
    expect(drive.anropen).not.toContain("flytta natt");
  },
);

test("går pågående körningar inte att fråga efter är det ett fel, och Drive rörs inte", async () => {
  const drive = treFiler();
  const annanPagar = () => Promise.reject(new Korningsfel("Cloud Run svarade inte"));

  const korningen = await korSorteringen({ drive, korningar: { annanPagar } });

  kontrolleraAvbruten(korningen);
  expect(drive.anropen).toEqual([]);
});

/** Kontrollerar att en körning mot en enhet med fel mappar avbryts utan att ändra något. */
const kontrolleraFelMappar = async (drive: DriveIMinnet): Promise<void> => {
  const fore = drive.ogonblicksbild();

  const korningen = await korSorteringen({ drive });

  kontrolleraAvbruten(korningen);
  expect(korningen.rader).toEqual([]);
  expect(drive.ogonblicksbild()).toEqual(fore);
};

test.each(["Osorterat", "Sorterat"])(
  "saknas mappen %s i enhetens rot avbryts körningen, och mappen skapas inte",
  async (saknad) => {
    const mapparna = MAPPARNA.filter((namn) => namn !== saknad);

    await kontrolleraFelMappar(new DriveIMinnet().medMapparna(mapparna).laggFil(ljudfilen("natt")));
  },
);

test.each(MAPPARNA)("finns mappen %s två gånger i roten avbryts körningen", async (namn) => {
  await kontrolleraFelMappar(driveMed(ljudfilen("natt")).laggMapp("en-till", namn));
});

test("två undermappar med samma namn i Osorterat avbryter inte körningen", async () => {
  const drive = driveMed()
    .laggMapp("ena", "Skivor", OSORTERAT)
    .laggMapp("andra", "Skivor", OSORTERAT);

  expect(await korSorteringen({ drive })).toMatchObject({ slutkod: 0 });
});

test("en konfiguration som underkänns avslutar körningen innan Drive nås", async () => {
  const drive = treFiler();
  const underkand = { genrer: { ...GENRER, genrer: [] }, installningar: INSTALLNINGAR };

  const { slutkod, rader, sammanstallningar, felposter } = await korSorteringen({
    drive,
    konfiguration: { las: () => Promise.resolve(underkand) },
  });

  expect({ slutkod, rader, sammanstallningar, anropen: drive.anropen }).toEqual({
    slutkod: 1,
    rader: [],
    sammanstallningar: [],
    anropen: [],
  });
  expect(felposter).toEqual([{ fel: expect.stringMatching(/\S/) as unknown }]);
});
