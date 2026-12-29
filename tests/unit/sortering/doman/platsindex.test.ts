// Indexet över platser och upptagna namn, och löpnumret (T072, data-model.md `Index`, FR-004a,
// R15 punkt 5). MD5 i indexet kommer i fas 3.
import { expect, test } from "vitest";

import type { Beslut } from "../../../../src/sortering/doman/beslut.ts";
import {
  ledigtNamn,
  skapaIndex,
  uppdateraIndex,
} from "../../../../src/sortering/doman/platsindex.ts";
import { OTOLKBAR } from "../../../../src/sortering/doman/skal.ts";
import { nyckeln } from "../../../../src/sortering/doman/sorteringsplats.ts";
import { PLATSEN } from "../../../hjalp/sortering.ts";

const GAMLA = "Pop/Stig Spigg/Stig Spigg - Kväll.mp3";
const FLYTTA: Beslut = { typ: "flytta", plats: PLATSEN };
const MANUELL: Beslut = { typ: "manuell", skal: OTOLKBAR, namn: "natt (2).mp3" };

const INDEXET = skapaIndex({
  platser: [{ nyckel: GAMLA, filId: "fil-kvall" }],
  manuell: ["natt.mp3"],
  dubbletter: ["dag.mp3"],
});

test("indexet har platserna i Sorterat med fil-id och de upptagna namnen per mapp", () => {
  expect(INDEXET).toEqual({
    platser: new Map([[GAMLA, "fil-kvall"]]),
    manuell: new Set(["natt.mp3"]),
    dubbletter: new Set(["dag.mp3"]),
  });
});

test("en flytt tar platsen i indexet för filen", () => {
  expect(uppdateraIndex(INDEXET, "fil-natt", FLYTTA)).toEqual({
    ...INDEXET,
    platser: new Map([
      [GAMLA, "fil-kvall"],
      [nyckeln(PLATSEN), "fil-natt"],
    ]),
  });
});

test("en fil till Manuell hantering tar sitt namn där", () => {
  expect(uppdateraIndex(INDEXET, "fil-natt", MANUELL)).toEqual({
    ...INDEXET,
    manuell: new Set(["natt.mp3", "natt (2).mp3"]),
  });
});

test("en fil som väntar ändrar inte indexet", () => {
  expect(uppdateraIndex(INDEXET, "fil-natt", { typ: "vanta" })).toEqual(INDEXET);
});

test.each([FLYTTA, MANUELL])("beslutet $typ lämnar det tidigare indexet oförändrat", (beslut) => {
  const index = skapaIndex({ platser: [], manuell: [], dubbletter: [] });

  uppdateraIndex(index, "fil-natt", beslut);

  expect(index).toEqual({ platser: new Map(), manuell: new Set(), dubbletter: new Set() });
});

test("ett namn i NFD som läggs i Manuell hantering är sedan upptaget i NFC", () => {
  const beslut: Beslut = { ...MANUELL, namn: "kväll.mp3".normalize("NFD") };
  const index = uppdateraIndex(INDEXET, "fil-natt", beslut);

  expect(ledigtNamn("kväll.mp3".normalize("NFC"), index.manuell)).toBe(
    "kväll (2).mp3".normalize("NFC"),
  );
});

test.each([
  { namn: "natt.mp3", upptagna: [], ledigt: "natt.mp3" },
  { namn: "natt.mp3", upptagna: ["dag.mp3"], ledigt: "natt.mp3" },
  { namn: "natt.mp3", upptagna: ["natt.mp3"], ledigt: "natt (2).mp3" },
  { namn: "natt.mp3", upptagna: ["natt.mp3", "natt (2).mp3"], ledigt: "natt (3).mp3" },
  { namn: "NATT.MP3", upptagna: ["NATT.MP3"], ledigt: "NATT (2).MP3" },
  { namn: "natt", upptagna: ["natt"], ledigt: "natt (2)" },
])("$namn får namnet $ledigt när $upptagna är upptagna", ({ namn, upptagna, ledigt }) => {
  expect(ledigtNamn(namn, new Set(upptagna))).toBe(ledigt);
});
