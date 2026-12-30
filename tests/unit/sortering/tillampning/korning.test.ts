// Körningen som flyttar filer: flytten, mapparna, kontrollen före flytten, revisionsraderna,
// tidsbudgeten och en annan pågående körning (T075, FR-005a, R15 punkt 3–5, R16 punkt 1, 2, 4 och 5
// och R20 punkt 5 i specs/002-sortering). Felen prövas i korningensFel.test.ts och besluten, som är
// desamma som i en provkörning, i provkorning.test.ts.
import { createHash } from "node:crypto";

import { expect, test } from "vitest";

import type { Musikfil } from "../../../../src/sortering/doman/musikfil.ts";
import { DriveIMinnet, MAPPARNA, mappId } from "../../../hjalp/driveIMinnet.ts";
import { korSorteringen } from "../../../hjalp/korning.ts";
import {
  driveMed,
  ljudfilen,
  OSORTERAT,
  SORTERAT,
  StalldKlocka,
  type Portarna,
} from "../../../hjalp/provkorning.ts";
import { INSTALLNINGAR, taggarna } from "../../../hjalp/sortering.ts";

const PLATSENS_NAMN = "Ture Turbot - Natt i Linköping.mp3";
const PLATSEN = `Sorterat/House/Ture Turbot/${PLATSENS_NAMN}`;

const md5 = (text: string): string => createHash("md5").update(text).digest("hex");

const filen = (drive: DriveIMinnet, id: string): Musikfil | undefined =>
  drive.ogonblicksbild().find((en) => en.id === id);

/** Sökvägarna till alla filer i Drive. */
const sokvagarna = (drive: DriveIMinnet): readonly string[] =>
  drive.filerna().map(({ sokvag }) => sokvag);

test("en fil flyttas till sin plats, märkt, med samma innehåll och ändringsdatum", async () => {
  const drive = driveMed(ljudfilen("natt"));
  const fore = filen(drive, "natt");

  const { slutkod, sammanstallningar, felposter } = await korSorteringen({ drive });

  expect({ slutkod, felposter }).toEqual({ slutkod: 0, felposter: [] });
  expect(drive.filerna()).toEqual([{ sokvag: PLATSEN, md5: md5("natt") }]);
  expect(filen(drive, "natt")).toMatchObject({
    andrad: fore?.andrad,
    skapad: fore?.skapad,
    markning: { plats: md5(`House/Ture Turbot/${PLATSENS_NAMN}`) },
  });
  expect(sammanstallningar).toEqual([
    { flyttade: 1, manuell: [], vantar: 0, kvar: 0, utfall: "klar" },
  ]);
});

test("en fil till Manuell hantering får nästa lediga namn och ingen märkning", async () => {
  const drive = driveMed(
    ljudfilen("gammal", { namn: "natt.mp3", foralder: mappId("Manuell hantering") }),
    ljudfilen("natt"),
  );
  const fore = filen(drive, "natt");

  const { slutkod, rader } = await korSorteringen({ drive, taggar: { natt: null } });

  expect(slutkod).toBe(0);
  expect(filen(drive, "natt")).toEqual({
    ...fore,
    foralder: mappId("Manuell hantering"),
    namn: "natt (2).mp3",
  });
  expect(rader.map(({ status, namnEfter }) => [status, namnEfter])).toEqual([
    ["paborjad", "natt (2).mp3"],
    ["klar", "natt (2).mp3"],
  ]);
});

test("ett Google-dokument utan MD5 flyttas till Manuell hantering", async () => {
  const drive = driveMed({ id: "dokument", namn: "x.mp3", foralder: OSORTERAT });

  const { slutkod, rader } = await korSorteringen({ drive });

  expect(slutkod).toBe(0);
  expect(drive.filerna()).toEqual([{ sokvag: "Manuell hantering/x.mp3", md5: null }]);
  expect(rader.map(({ status }) => status)).toEqual(["paborjad", "klar"]);
});

test("raden paborjad skrivs före flytten och raden klar efter, med samma fält", async () => {
  const drive = driveMed(ljudfilen("natt"));
  let foreFlytten: unknown[] = [];
  const skrivna: unknown[] = [];
  drive.foreAnrop("flytta natt", () => {
    foreFlytten = [...skrivna];
  });

  const { rader } = await korSorteringen({
    drive,
    vidRad: (raden) => {
      skrivna.push(raden);
    },
  });

  const falten = {
    handelse: "flytt",
    filId: "natt",
    namnFore: "natt.mp3",
    namnEfter: PLATSENS_NAMN,
    mappFore: "Osorterat",
    mappEfter: "Sorterat/House/Ture Turbot",
    taggar: { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" },
  };
  expect(foreFlytten).toEqual([{ ...falten, status: "paborjad" }]);
  expect(rader).toEqual([
    { ...falten, status: "paborjad" },
    { ...falten, status: "klar" },
  ]);
});

// Klockan står på 08:00 och väntetiden är 5 minuter.
test.each(["skapad", "andrad"])(
  "en fil som väntar (FR-002a), med ny tid i %s, läses inte igen, flyttas inte och räknas i vantar",
  async (tiden) => {
    const drive = driveMed(
      ljudfilen("ny", { [tiden]: new Date("2027-01-10T07:56:00Z") }),
      ljudfilen("natt"),
    );
    const fore = filen(drive, "ny");

    const { slutkod, rader, sammanstallningar } = await korSorteringen({ drive });

    expect(slutkod).toBe(0);
    expect(filen(drive, "ny")).toEqual(fore);
    expect(drive.anropen.filter((anropet) => anropet.endsWith(" ny"))).toEqual([]);
    expect(rader.map(({ filId }) => filId)).toEqual(["natt", "natt"]);
    expect(sammanstallningar).toEqual([
      { flyttade: 1, manuell: [], vantar: 1, kvar: 0, utfall: "klar" },
    ]);
  },
);

const FORE_FLYTTEN: readonly {
  readonly fall: string;
  readonly andra: (drive: DriveIMinnet) => void;
}[] = [
  {
    fall: "har flyttats till en undermapp i Osorterat",
    andra: (drive) => {
      drive.andra("a", { foralder: "undermapp" });
    },
  },
  {
    fall: "har flyttats ut ur Osorterat",
    andra: (drive) => {
      drive.andra("a", { foralder: mappId("Dubbletter") });
    },
  },
  {
    fall: "har fått ett nytt namn",
    andra: (drive) => {
      drive.andra("a", { namn: "nytt.mp3" });
    },
  },
  {
    fall: "har fått nytt innehåll",
    andra: (drive) => {
      drive.andra("a", { md5: md5("nytt") });
    },
  },
  {
    fall: "ligger i papperskorgen",
    andra: (drive) => {
      drive.slang("a");
    },
  },
];

test.each(FORE_FLYTTEN)(
  "en fil som $fall efter genomgången hoppas över, räknas i vantar och får ingen rad",
  async ({ andra }) => {
    const drive = driveMed(ljudfilen("a"), ljudfilen("b")).laggMapp("undermapp", "Ny", OSORTERAT);
    let andrad: Musikfil | undefined;
    const vidLasning = (id: string): void => {
      if (id === "a") {
        andra(drive);
        andrad = filen(drive, "a");
      }
    };

    const { slutkod, rader, sammanstallningar } = await korSorteringen({ drive, vidLasning });

    expect(slutkod).toBe(0);
    expect(filen(drive, "a")).toEqual(andrad);
    // Filen b har samma taggar. Den får platsen, eftersom a aldrig tog den.
    expect(rader.map(({ filId, handelse, status }) => [filId, handelse, status])).toEqual([
      ["b", "flytt", "paborjad"],
      ["b", "flytt", "klar"],
    ]);
    expect(sammanstallningar).toEqual([
      { flyttade: 1, manuell: [], vantar: 1, kvar: 0, utfall: "klar" },
    ]);
  },
);

test("en fil till Manuell hantering som har ändrats hoppas över på samma sätt", async () => {
  const drive = driveMed(ljudfilen("natt"));
  const vidLasning = (): void => {
    drive.andra("natt", { namn: "nytt.mp3" });
  };

  const { rader, sammanstallningar } = await korSorteringen({
    drive,
    vidLasning,
    taggar: { natt: null },
  });

  expect(sokvagarna(drive)).toEqual(["Osorterat/nytt.mp3"]);
  expect(rader).toEqual([]);
  expect(sammanstallningar).toEqual([
    { flyttade: 0, manuell: [], vantar: 1, kvar: 0, utfall: "klar" },
  ]);
});

test("filen behåller ändringsdatumet från läsningen precis före flytten", async () => {
  const drive = driveMed(ljudfilen("natt"));
  const nytt = new Date("2015-03-01T12:00:00Z");
  const vidLasning = (): void => {
    drive.andra("natt", { andrad: nytt });
  };

  const { slutkod } = await korSorteringen({ drive, vidLasning });

  expect(slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([PLATSEN]);
  expect(filen(drive, "natt")?.andrad).toEqual(nytt);
});

test("två filer av samma artist får en gemensam mapp, som skapas en gång", async () => {
  const drive = driveMed(ljudfilen("a"), ljudfilen("b"));

  await korSorteringen({ drive, taggar: { b: taggarna({ titel: "Kväll" }) } });

  expect(sokvagarna(drive)).toEqual([
    "Sorterat/House/Ture Turbot/Ture Turbot - Kväll.mp3",
    PLATSEN,
  ]);
  expect(drive.mapparna()).toEqual([
    "Dubbletter",
    "Manuell hantering",
    "Osorterat",
    "Sorterat",
    "Sorterat/House",
    "Sorterat/House/Ture Turbot",
  ]);
});

// Björn i NFC och NFD ger samma mapp (R17 punkt 7).
test.each(["NFC", "NFD"])("mappar som finns i Sorterat används, med namnet i %s", async (kod) => {
  const drive = driveMed(ljudfilen("natt"))
    .laggMapp("genren", "House", SORTERAT)
    .laggMapp("artisten", "Björn".normalize(kod), "genren");
  const fore = drive.mapparna();

  await korSorteringen({
    drive,
    taggar: { natt: taggarna({ artister: ["Björn".normalize("NFC")] }) },
  });

  expect(filen(drive, "natt")?.foralder).toBe("artisten");
  expect(drive.mapparna()).toEqual(fore);
});

test("en genre i en undermapp ger båda mapparna under Sorterat", async () => {
  const konfiguration: Portarna["konfiguration"] = {
    las: () =>
      Promise.resolve({
        genrer: { genrer: ["Övrigt/Polka"], regler: [{ tagg: "Hambo", genre: "Övrigt/Polka" }] },
        installningar: INSTALLNINGAR,
      }),
  };
  const drive = driveMed(ljudfilen("natt"));

  await korSorteringen({
    drive,
    konfiguration,
    taggar: { natt: taggarna({ genrer: ["Hambo"] }) },
  });

  expect(sokvagarna(drive)).toEqual([`Sorterat/Övrigt/Polka/Ture Turbot/${PLATSENS_NAMN}`]);
  expect(filen(drive, "natt")?.markning).toEqual({
    plats: md5(`Övrigt/Polka/Ture Turbot/${PLATSENS_NAMN}`),
  });
});

test.each(["Manuell hantering", "Dubbletter"])(
  "mappen %s skapas i enhetens rot när den saknas",
  async (saknad) => {
    const drive = new DriveIMinnet()
      .medMapparna(MAPPARNA.filter((namn) => namn !== saknad))
      .laggFil(ljudfilen("natt"));

    const { slutkod } = await korSorteringen({ drive, taggar: { natt: null } });

    expect(slutkod).toBe(0);
    expect(drive.mapparna()).toEqual(["Dubbletter", "Manuell hantering", "Osorterat", "Sorterat"]);
    expect(sokvagarna(drive)).toEqual(["Manuell hantering/natt.mp3"]);
  },
);

test("efter tidsbudgeten avslutas filen som pågår, och resten ligger kvar", async () => {
  const klocka = new StalldKlocka();
  const drive = driveMed(ljudfilen("a"), ljudfilen("b")).foreAnrop("flytta a", () => {
    klocka.framMinuter(8);
  });

  const { slutkod, rader, sammanstallningar } = await korSorteringen({ drive }, klocka);

  expect(slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Osorterat/b.mp3", PLATSEN]);
  expect(rader.map(({ filId, status }) => [filId, status])).toEqual([
    ["a", "paborjad"],
    ["a", "klar"],
  ]);
  expect(sammanstallningar).toEqual([
    { flyttade: 1, manuell: [], vantar: 0, kvar: 1, utfall: "klar" },
  ]);
});

test("pågår en annan körning görs inget i Drive, och utfallet är upptagen med slutkod 0", async () => {
  const drive = driveMed(ljudfilen("natt"));

  const { slutkod, rader, sammanstallningar, felposter } = await korSorteringen({
    drive,
    korningar: { annanPagar: () => Promise.resolve(true) },
  });

  expect({ slutkod, rader, felposter, anropen: drive.anropen }).toEqual({
    slutkod: 0,
    rader: [],
    felposter: [],
    anropen: [],
  });
  expect(sammanstallningar).toEqual([
    { flyttade: 0, manuell: [], vantar: 0, kvar: 0, utfall: "upptagen" },
  ]);
});
