// Sorteringsplatsen och nyckeln för indexet (T070, FR-001, FR-008, FR-014, R17 punkt 7).
import { expect, test } from "vitest";

import {
  nyckeln,
  skapaArtistmapp,
  skapaSorteringsplats,
} from "../../../../src/sortering/doman/sorteringsplats.ts";
import { PLATSEN } from "../../../hjalp/sortering.ts";

const HOUSE = { namn: "House" };
const LATEN = { artister: ["Ture Turbot"], titel: "Natt i Linköping", andelse: "mp3" };

test("platsen har genren, artistmappen och filnamnet", () => {
  expect(skapaSorteringsplats(HOUSE, LATEN)).toEqual(PLATSEN);
});

test("nyckeln är platsens text", () => {
  expect(nyckeln(PLATSEN)).toBe("House/Ture Turbot/Ture Turbot - Natt i Linköping.mp3");
});

test("en låt med en medverkande artist hamnar i huvudartistens mapp med hela artisten i namnet", () => {
  const laten = { ...LATEN, artister: ["Ture Turbot feat. Stig Spigg"], titel: "Kväll" };

  expect(skapaSorteringsplats(HOUSE, laten)).toEqual({
    genre: HOUSE,
    artistmapp: "Ture Turbot",
    filnamn: { namn: "Ture Turbot feat. Stig Spigg - Kväll.mp3", andelse: "mp3" },
  });
});

test.each([
  { artist: "Ture/Stig", mapp: "Ture_Stig" },
  { artist: ".Ture", mapp: "_Ture" },
  { artist: "Ture T.", mapp: "Ture T_" },
  { artist: "-Ture", mapp: "_Ture" },
  { artist: " Ture ", mapp: "Ture" },
  { artist: "Ture & Stig", mapp: "Ture & Stig" },
])("artisten '$artist' ger artistmappen '$mapp'", ({ artist, mapp }) => {
  expect(skapaSorteringsplats(HOUSE, { ...LATEN, artister: [artist] })).toMatchObject({
    artistmapp: mapp,
  });
});

test.each([
  {
    fall: "två värden",
    artister: ["Ture Turbot", "Stig Spigg"],
    plats: "Ture Turbot/Ture Turbot, Stig Spigg - Natt.mp3",
  },
  {
    fall: "feat. i det första värdet",
    artister: ["Ture Turbot feat. Gun Gädda", "Stig Spigg"],
    plats: "Ture Turbot/Ture Turbot feat. Gun Gädda, Stig Spigg - Natt.mp3",
  },
  {
    fall: "ett kommatecken inne i det första värdet",
    artister: ["Turbot, Ture", "Stig Spigg"],
    plats: "Turbot, Ture/Turbot, Ture, Stig Spigg - Natt.mp3",
  },
])("det första artistvärdet ger artistmappen: $fall", ({ artister, plats }) => {
  const [artistmapp, namn] = plats.split("/");

  expect(skapaSorteringsplats(HOUSE, { ...LATEN, artister, titel: "Natt" })).toEqual({
    genre: HOUSE,
    artistmapp,
    filnamn: { namn, andelse: "mp3" },
  });
});

test("en artistmapp längre än 255 byte kortas utan att ett tecken delas", () => {
  expect(skapaArtistmapp({ namn: "ö".repeat(200) })).toBe("ö".repeat(127));
});

test("en låt vars filnamn inte ryms har ingen plats", () => {
  expect(skapaSorteringsplats(HOUSE, { ...LATEN, artister: ["a".repeat(300)] })).toBeNull();
});

test("en artist i NFD ger artistmappen i NFC", () => {
  const namn = "Björn".normalize("NFD");

  expect(skapaArtistmapp({ namn })).toBe("Björn".normalize("NFC"));
});
