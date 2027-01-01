// Genremapparna i Osorterat, genom beslutet (T199, FR-013a, FR-003e och R17 punkt 6 i
// specs/002-sortering). `undermappar` är namnen på mapparna från Osorterat ner till filen, den
// yttersta först, och tom för en fil direkt i Osorterat.
import { expect, test } from "vitest";

import { besluta } from "../../../../src/sortering/doman/beslut.ts";
import { skapaIndex } from "../../../../src/sortering/doman/platsindex.ts";
import type { Taggar } from "../../../../src/sortering/doman/taggar.ts";
import { enFil, KONFIGURATION, NU, taggarna } from "../../../hjalp/sortering.ts";

const TOMT = skapaIndex({ platser: [], manuell: [], dubbletter: [] });

const GENRELISTA = {
  genrer: ["Rock", "Pop", "Småländsk Disco", "Radio/Punk", "Dance", "Dance/Techno"],
  regler: [
    { tagg: "Rock", genre: "Pop" },
    { tagg: "Rockabilly", genre: "Rock" },
  ],
};

type Underlag = Parameters<typeof besluta>[0];

/** Beslutet för `natt.mp3` i undermapparna, med genretaggen Pop och det som testet ändrar. */
const beslutetI = (undermappar: readonly string[], andrat: Partial<Underlag> = {}) =>
  besluta({
    fil: enFil(),
    undermappar,
    taggar: taggarna({ genrer: ["Pop"] }),
    index: TOMT,
    konfiguration: { ...KONFIGURATION, genrelista: GENRELISTA },
    nu: NU,
    ...andrat,
  });

const flyttasTill = (genre: string) => ({ typ: "flytta", plats: { genre: { namn: genre } } });

const manuell = (typ: string, text: string) => ({
  typ: "manuell",
  skal: { typ, text },
  namn: "natt.mp3",
});

test.each([
  { fall: "som i listan", undermappar: ["Rock"], genre: "Rock" },
  { fall: "med andra versaler", undermappar: ["rOCK"], genre: "Rock" },
  { fall: "med yttre blanksteg", undermappar: [" Rock "], genre: "Rock" },
  { fall: "i två nivåer", undermappar: ["Radio", "Punk"], genre: "Radio/Punk" },
  {
    fall: "i två nivåer med andra versaler och yttre blanksteg",
    undermappar: ["radio ", " punk"],
    genre: "Radio/Punk",
  },
])("en genremapp $fall avgör genren före genretaggen", ({ undermappar, genre }) => {
  expect(beslutetI(undermappar)).toMatchObject(flyttasTill(genre));
});

test.each([
  { iListan: "NFC", iMappen: "NFD" },
  { iListan: "NFD", iMappen: "NFC" },
])("en genre i $iListan matchar en genremapp i $iMappen", ({ iListan, iMappen }) => {
  const genren = "Småländsk Disco";
  const genrelista = { genrer: ["Pop", genren.normalize(iListan)], regler: [] };

  expect(
    beslutetI([genren.normalize(iMappen)], { konfiguration: { ...KONFIGURATION, genrelista } }),
  ).toMatchObject(flyttasTill(genren.normalize("NFC")));
});

test.each([
  { undermappar: ["Rock", "Nytt album"], genre: "Rock" },
  { undermappar: ["Rock", "Nytt album", "Skiva 2"], genre: "Rock" },
  { undermappar: ["Rock", "Pop"], genre: "Rock" },
  { undermappar: ["Radio", "Punk", "Nytt album"], genre: "Radio/Punk" },
])("mapparna inne i en genremapp följer den: $undermappar", ({ undermappar, genre }) => {
  expect(beslutetI(undermappar)).toMatchObject(flyttasTill(genre));
});

test.each([
  { undermappar: ["Dance"], genre: "Dance" },
  { undermappar: ["Dance", "Nytt"], genre: "Dance" },
  { undermappar: ["Dance", "Techno"], genre: "Dance/Techno" },
  { undermappar: ["Dance", "Techno", "Nytt album"], genre: "Dance/Techno" },
  { undermappar: ["Dance", "Nytt", "Techno"], genre: "Dance" },
])("den djupaste genremappen avgör: $undermappar ger $genre", ({ undermappar, genre }) => {
  expect(beslutetI(undermappar)).toMatchObject(flyttasTill(genre));
});

test("den djupaste genremappen avgör oavsett ordningen i genrelistan", () => {
  const genrelista = { genrer: ["Pop", "Dance/Techno", "Dance"], regler: [] };
  const konfiguration = { ...KONFIGURATION, genrelista };

  expect(beslutetI(["Dance", "Techno"], { konfiguration })).toMatchObject(
    flyttasTill("Dance/Techno"),
  );
});

test.each([
  { fall: "saknas", genrer: [] },
  { fall: "är okänd", genrer: ["Polka"] },
  { fall: "har en mappningsregel", genrer: ["Rock"] },
])("genremappen avgör när genretaggen $fall", ({ genrer }) => {
  expect(beslutetI(["Rock"], { taggar: taggarna({ genrer }) })).toMatchObject(flyttasTill("Rock"));
});

const INTE_GENREMAPPAR = [
  { fall: "direkt i Osorterat", undermappar: [] },
  { fall: "i en mapp utan genrens namn", undermappar: ["Skivor"] },
  { fall: "i en mapp med en genres namn inne i en annan mapp", undermappar: ["Skivor", "Rock"] },
  { fall: "i Radio utan undermapp", undermappar: ["Radio"] },
  { fall: "i en genre utan undermapp i Radio", undermappar: ["Radio", "Rock"] },
  { fall: "i en undermapps namn direkt i Osorterat", undermappar: ["Punk"] },
  { fall: "i en mapp med en mappningsregels namn", undermappar: ["Rockabilly"] },
  { fall: "i en mapp med / i en genres namn", undermappar: ["Radio/Punk"] },
  { fall: "i en mapp vars namn börjar med en genre och /", undermappar: ["Rock/Live"] },
];

test.each(INTE_GENREMAPPAR)("genretaggen avgör för en fil $fall", ({ undermappar }) => {
  expect(beslutetI(undermappar)).toMatchObject(flyttasTill("Pop"));
});

test.each(INTE_GENREMAPPAR)("genren saknas utan genretagg för en fil $fall", ({ undermappar }) => {
  expect(beslutetI(undermappar, { taggar: taggarna({ genrer: [] }) })).toEqual(
    manuell("saknas", "genre saknades"),
  );
});

test.each([
  { fall: "artisten", taggar: { artister: [] }, text: "artist saknades" },
  { fall: "titeln", taggar: { titel: null }, text: "titel saknades" },
  {
    fall: "genren och artisten",
    taggar: { genrer: [], artister: [] },
    text: "artist saknades",
  },
  { fall: "genren och titeln", taggar: { genrer: [], titel: null }, text: "titel saknades" },
] satisfies { fall: string; taggar: Partial<Taggar>; text: string }[])(
  "skälet i en genremapp är '$text' när $fall saknas",
  ({ taggar, text }) => {
    expect(beslutetI(["Rock"], { taggar: taggarna(taggar) })).toEqual(manuell("saknas", text));
  },
);

test("en fil i en genremapp vars taggar inte gick att läsa går inte att tolka", () => {
  expect(beslutetI(["Rock"], { taggar: null })).toEqual(manuell("otolkbar", "går inte att tolka"));
});

test("en upptagen plats i genremappens genre ger en krock", () => {
  const platsen = "Rock/Ture Turbot - Natt i Linköping.mp3";
  const index = skapaIndex({
    platser: [{ nyckel: platsen, filId: "fil-sorterad", md5: null }],
    manuell: [],
    dubbletter: [],
  });

  expect(beslutetI(["Rock"], { index })).toEqual(manuell("krock", `krock med ${platsen}`));
});
