// Sorteringsplatsen och nyckeln för indexet (T070 och T201, FR-001, FR-008, FR-014, R17 punkt 7).
import { expect, test } from "vitest";

import { nyckeln, skapaSorteringsplats } from "../../../../src/sortering/doman/sorteringsplats.ts";
import { PLATSEN } from "../../../hjalp/sortering.ts";

const HOUSE = { namn: "House" };
const LATEN = { artister: ["Ture Turbot"], titel: "Natt i Linköping", andelse: "mp3" };

test("platsen har bara genren och filnamnet", () => {
  expect(skapaSorteringsplats(HOUSE, LATEN)).toEqual(PLATSEN);
});

test.each([
  { genre: "House", nyckel: "House/Ture Turbot - Natt i Linköping.mp3" },
  { genre: "Dance/Techno", nyckel: "Dance/Techno/Ture Turbot - Natt i Linköping.mp3" },
])("nyckeln för en plats i $genre är genren och filnamnet", ({ genre, nyckel }) => {
  expect(nyckeln({ ...PLATSEN, genre: { namn: genre } })).toBe(nyckel);
});

test.each([
  { fall: "en medverkande artist", artister: ["Ture Turbot feat. Stig Spigg"] },
  { fall: "en medverkande artist i parentes", artister: ["Ture Turbot (ft. Stig Spigg)"] },
  { fall: "&", artister: ["Ture & Stig"] },
])("hela artistfältet står i filnamnet och ger ingen mapp: $fall", ({ artister }) => {
  expect(skapaSorteringsplats(HOUSE, { ...LATEN, artister, titel: "Kväll" })).toEqual({
    genre: HOUSE,
    filnamn: { namn: `${artister.join()} - Kväll.mp3`, andelse: "mp3" },
  });
});

test("flera artistvärden står i filnamnet med kommatecken emellan och ger ingen mapp", () => {
  const laten = { artister: ["Ture Turbot", "Stig Spigg"], titel: "Natt", andelse: "flac" };

  expect(skapaSorteringsplats(HOUSE, laten)).toEqual({
    genre: HOUSE,
    filnamn: { namn: "Ture Turbot, Stig Spigg - Natt.flac", andelse: "flac" },
  });
});

test("ett snedstreck i artisten blir _ och ger ingen mapp", () => {
  const plats = skapaSorteringsplats(HOUSE, { ...LATEN, artister: ["Ture/Stig"], titel: "Natt" });

  expect(plats).toMatchObject({ filnamn: { namn: "Ture_Stig - Natt.mp3" } });
});
