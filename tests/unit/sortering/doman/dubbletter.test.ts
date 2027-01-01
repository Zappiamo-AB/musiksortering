// Beslutet `Dubblett` på sin plats i ordningen i specs/002-sortering/data-model.md, avsnittet Beslut
// (T105, FR-003a, FR-004a och R26 punkt 7).
import { expect, test } from "vitest";

import { besluta, kanAndrasAvNyGenre } from "../../../../src/sortering/doman/beslut.ts";
import { skapaIndex } from "../../../../src/sortering/doman/platsindex.ts";
import { enFil, KONFIGURATION, NU, taggarna } from "../../../hjalp/sortering.ts";

const SAMMA_MD5 = "0123456789abcdef0123456789abcdef";
const PLATSEN = "House/Ture Turbot - Natt i Linköping.mp3";
const TVA_MINUTER_SEDAN = new Date("2027-01-10T07:58:00Z");

type Underlag = Parameters<typeof besluta>[0];

/** Sorterat har en fil på platsen, och namnen är upptagna i de andra mapparna. */
const indexMed = ({
  platsen = PLATSEN,
  manuell = [],
  dubbletter = [],
}: {
  readonly platsen?: string;
  readonly manuell?: readonly string[];
  readonly dubbletter?: readonly string[];
} = {}) =>
  skapaIndex({
    platser: [{ nyckel: platsen, filId: "fil-sorterad", md5: SAMMA_MD5 }],
    manuell,
    dubbletter,
  });

/** Underlaget för `natt.mp3`, som har samma innehåll som filen i Sorterat. */
const underlaget = (andrat: Partial<Underlag> = {}): Underlag => ({
  fil: enFil({ md5: SAMMA_MD5 }),
  undermappar: [],
  taggar: taggarna(),
  index: indexMed(),
  konfiguration: KONFIGURATION,
  nu: NU,
  ...andrat,
});

const beslutet = (andrat: Partial<Underlag> = {}) => besluta(underlaget(andrat));

const DUBBLETTEN = {
  typ: "dubblett",
  skal: { typ: "dubblett", text: `dubblett av ${PLATSEN}` },
  dubblettAv: { filId: "fil-sorterad", sokvag: `Sorterat/${PLATSEN}` },
  namn: "natt.mp3",
};

test.each<{ fall: string; andrat: Partial<Underlag> }>([
  { fall: "platsen är upptagen av samma innehåll", andrat: {} },
  { fall: "taggarna ger en annan plats", andrat: { taggar: taggarna({ titel: "Kväll" }) } },
  { fall: "taggarna inte går att tolka", andrat: { taggar: null } },
  {
    fall: "taggarna saknas",
    andrat: { taggar: taggarna({ genrer: [], artister: [], titel: null }) },
  },
  { fall: "genren är okänd", andrat: { taggar: taggarna({ genrer: ["Polka"] }) } },
  { fall: "filen ligger i en genremapp", andrat: { undermappar: ["Pop"] } },
])("en fil med samma MD5 som en fil i Sorterat är en dubblett när $fall", ({ andrat }) => {
  expect(beslutet(andrat)).toEqual(DUBBLETTEN);
});

test("dubbletten anger filen med samma innehåll, också när en annan fil har platsen", () => {
  const index = skapaIndex({
    platser: [
      { nyckel: PLATSEN, filId: "fil-annan", md5: "fedcba9876543210fedcba9876543210" },
      { nyckel: "Pop/Stig Spigg - Kväll.mp3", filId: "fil-sorterad", md5: SAMMA_MD5 },
    ],
    manuell: [],
    dubbletter: [],
  });

  expect(beslutet({ index })).toEqual({
    ...DUBBLETTEN,
    skal: { typ: "dubblett", text: "dubblett av Pop/Stig Spigg - Kväll.mp3" },
    dubblettAv: { filId: "fil-sorterad", sokvag: "Sorterat/Pop/Stig Spigg - Kväll.mp3" },
  });
});

test.each([
  { upptagna: { dubbletter: ["natt.mp3"] }, namn: "natt (2).mp3" },
  { upptagna: { dubbletter: ["natt.mp3", "natt (2).mp3"] }, namn: "natt (3).mp3" },
  { upptagna: { manuell: ["natt.mp3"] }, namn: "natt.mp3" },
])("dubbletten får namnet $namn när $upptagna är upptagna", ({ upptagna, namn }) => {
  expect(beslutet({ index: indexMed(upptagna) })).toEqual({ ...DUBBLETTEN, namn });
});

test("sökvägen börjar med namnet på Sorterat i konfigurationen", () => {
  const { installningar } = KONFIGURATION;
  const mappar = { ...installningar.mappar, sorterat: "Klart" };
  const konfiguration = { ...KONFIGURATION, installningar: { ...installningar, mappar } };

  expect(beslutet({ konfiguration })).toMatchObject({
    skal: { text: `dubblett av ${PLATSEN}` },
    dubblettAv: { sokvag: `Klart/${PLATSEN}` },
  });
});

// Kontrollerna som kommer före `Dubblett` i ordningen.
test.each([
  {
    fall: "en fil som är nyare än väntetiden väntar",
    fil: enFil({ md5: SAMMA_MD5, andrad: TVA_MINUTER_SEDAN }),
    beslut: { typ: "vanta" },
  },
  {
    fall: "en zip-fil väntar",
    fil: enFil({ md5: SAMMA_MD5, namn: "paket.zip" }),
    beslut: { typ: "vanta" },
  },
  {
    fall: "en bild är inte ett ljudformat",
    fil: enFil({ md5: SAMMA_MD5, namn: "omslag.jpg" }),
    beslut: { typ: "manuell", skal: { typ: "inte-ljud" } },
  },
])("$fall, också med samma MD5 som en fil i Sorterat", ({ fil, beslut }) => {
  expect(beslutet({ fil, taggar: null })).toMatchObject(beslut);
});

test.each([
  { fall: "ligger i en mapp som inte är en känd genre", andrat: { undermappar: ["Skivor"] } },
  { fall: "har en okänd genre", andrat: { taggar: taggarna({ genrer: ["Polka"] }) } },
])("en ny genre ändrar inte beslutet för en dubblett som $fall", ({ andrat }) => {
  const dubbletten = underlaget(andrat);
  const annatInnehall = { ...dubbletten, fil: enFil({ md5: "fedcba9876543210fedcba9876543210" }) };

  expect(kanAndrasAvNyGenre(dubbletten, besluta(dubbletten))).toBe(false);
  expect(kanAndrasAvNyGenre(annatInnehall, besluta(annatInnehall))).toBe(true);
});
