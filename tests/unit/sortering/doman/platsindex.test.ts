// Indexet över platser och upptagna namn, och löpnumret (T072, data-model.md `Index`, FR-004a,
// R15 punkt 5), och MD5 i Sorterat (T105, FR-003a).
import { expect, test } from "vitest";

import type { Beslut } from "../../../../src/sortering/doman/beslut.ts";
import {
  ledigtNamn,
  skapaIndex,
  uppdateraIndex,
} from "../../../../src/sortering/doman/platsindex.ts";
import { dubblettAv, OTOLKBAR } from "../../../../src/sortering/doman/skal.ts";
import { nyckeln } from "../../../../src/sortering/doman/sorteringsplats.ts";
import { enFil, PLATSEN } from "../../../hjalp/sortering.ts";

const GAMLA = "Pop/Stig Spigg - Kväll.mp3";
const FLYTTA: Beslut = { typ: "flytta", plats: PLATSEN };
const MANUELL: Beslut = { typ: "manuell", skal: OTOLKBAR, namn: "natt (2).mp3" };

const DUBBLETT: Beslut = {
  typ: "dubblett",
  skal: dubblettAv(GAMLA),
  dubblettAv: { filId: "fil-kvall", sokvag: `Sorterat/${GAMLA}` },
  namn: "dag (2).mp3",
};

const NATTEN = enFil({ md5: "md5-natt" });

const INDEXET = skapaIndex({
  platser: [{ nyckel: GAMLA, filId: "fil-kvall", md5: "md5-kvall" }],
  manuell: ["natt.mp3"],
  dubbletter: ["dag.mp3"],
});

test("indexet har platserna i Sorterat med fil-id, MD5 och de upptagna namnen per mapp", () => {
  expect(INDEXET).toEqual({
    platser: new Map([[GAMLA, "fil-kvall"]]),
    md5: new Map([["md5-kvall", { filId: "fil-kvall", plats: GAMLA }]]),
    manuell: new Set(["natt.mp3"]),
    dubbletter: new Set(["dag.mp3"]),
  });
});

test("en flytt tar platsen i indexet för filen, och filens MD5 finns sedan i Sorterat", () => {
  expect(uppdateraIndex(INDEXET, NATTEN, FLYTTA)).toEqual({
    ...INDEXET,
    platser: new Map([
      [GAMLA, "fil-kvall"],
      [nyckeln(PLATSEN), "fil-natt"],
    ]),
    md5: new Map([
      ["md5-kvall", { filId: "fil-kvall", plats: GAMLA }],
      ["md5-natt", { filId: "fil-natt", plats: "House/Ture Turbot - Natt i Linköping.mp3" }],
    ]),
  });
});

test("en fil till Manuell hantering tar sitt namn där", () => {
  expect(uppdateraIndex(INDEXET, NATTEN, MANUELL)).toEqual({
    ...INDEXET,
    manuell: new Set(["natt.mp3", "natt (2).mp3"]),
  });
});

test("en dubblett tar sitt namn i Dubbletter och ändrar inget annat", () => {
  expect(uppdateraIndex(INDEXET, NATTEN, DUBBLETT)).toEqual({
    ...INDEXET,
    dubbletter: new Set(["dag.mp3", "dag (2).mp3"]),
  });
});

test("av flera filer i Sorterat med samma MD5 gäller den som står först", () => {
  const index = skapaIndex({
    platser: [
      { nyckel: "Pop/b.mp3", filId: "b", md5: "samma" },
      { nyckel: "House/a.mp3", filId: "a", md5: "samma" },
    ],
    manuell: [],
    dubbletter: [],
  });

  expect(index.md5).toEqual(new Map([["samma", { filId: "b", plats: "Pop/b.mp3" }]]));
  expect([...index.platser.values()].toSorted()).toEqual(["a", "b"]);
});

test("en fil utan MD5 tar sin plats men finns inte bland MD5 i Sorterat", () => {
  const index = skapaIndex({
    platser: [{ nyckel: GAMLA, filId: "dokument", md5: null }],
    manuell: [],
    dubbletter: [],
  });

  expect(index.platser).toEqual(new Map([[GAMLA, "dokument"]]));
  expect(index.md5).toEqual(new Map());
  expect(uppdateraIndex(index, enFil({ md5: null }), FLYTTA).md5).toEqual(new Map());
});

test("en fil som väntar ändrar inte indexet", () => {
  expect(uppdateraIndex(INDEXET, NATTEN, { typ: "vanta" })).toEqual(INDEXET);
});

test.each([FLYTTA, MANUELL, DUBBLETT])(
  "beslutet $typ lämnar det tidigare indexet oförändrat",
  (beslut) => {
    const index = skapaIndex({ platser: [], manuell: [], dubbletter: [] });

    uppdateraIndex(index, NATTEN, beslut);

    expect(index).toEqual({
      platser: new Map(),
      md5: new Map(),
      manuell: new Set(),
      dubbletter: new Set(),
    });
  },
);

test.each([
  { mappen: "Manuell hantering", beslutet: MANUELL, namnen: "manuell" },
  { mappen: "Dubbletter", beslutet: DUBBLETT, namnen: "dubbletter" },
] as const)(
  "ett namn i NFD som läggs i $mappen är sedan upptaget i NFC",
  ({ beslutet, namnen }) => {
    const beslut: Beslut = { ...beslutet, namn: "kväll.mp3".normalize("NFD") };
    const index = uppdateraIndex(INDEXET, NATTEN, beslut);

    expect(ledigtNamn("kväll.mp3".normalize("NFC"), index[namnen])).toBe(
      "kväll (2).mp3".normalize("NFC"),
    );
  },
);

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
