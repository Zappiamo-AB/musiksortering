// Matchningen mot genrelistan (T070, R17 punkt 6, FR-003e). Reglerna prövas i
// genreregler.test.ts.
import { expect, test } from "vitest";

import { matchaGenre } from "../../../../src/sortering/doman/genre.ts";
import { GENRER } from "../../../hjalp/sortering.ts";

test.each([
  { genretagg: "House", namn: "House" },
  { genretagg: "house ", namn: "House" },
  { genretagg: "  HOUSE", namn: "House" },
  { genretagg: "edm", namn: "EDM" },
])("genretaggen '$genretagg' ger genren $namn, skriven som i listan", ({ genretagg, namn }) => {
  expect(matchaGenre(genretagg, GENRER.genrer)).toEqual({ namn });
});

test("en genre med å, ä eller ö matchar oavsett hur tecknen är kodade i Unicode", () => {
  const genren = "Småländsk Pop".normalize("NFC");

  expect(matchaGenre(genren.normalize("NFD"), [genren])).toEqual({ namn: genren });
});

test.each(["Polka", "Deep House", "Hou se"])(
  "genretaggen '%s' finns inte i listan och ger ingen genre",
  (genretagg) => {
    expect(matchaGenre(genretagg, GENRER.genrer)).toBeNull();
  },
);
