// Filnamnet och ändelsen ur taggarna (T070, FR-008, FR-008a, R17 punkt 7 och 8).
import { expect, test } from "vitest";

import { andelsenUr, skapaFilnamn } from "../../../../src/sortering/doman/filnamn.ts";

const LATEN = { artist: "Ture Turbot", titel: "Natt i Linköping", andelse: "mp3" };

const namnet = (andrade: Partial<typeof LATEN>): string | undefined =>
  skapaFilnamn({ ...LATEN, ...andrade })?.namn;

test("filnamnet är artisten, titeln och ändelsen", () => {
  expect(skapaFilnamn(LATEN)).toEqual({
    namn: "Ture Turbot - Natt i Linköping.mp3",
    andelse: "mp3",
  });
});

test("hela artistfältet står kvar i filnamnet", () => {
  expect(namnet({ artist: "Ture Turbot feat. Stig Spigg", titel: "Kväll" })).toBe(
    "Ture Turbot feat. Stig Spigg - Kväll.mp3",
  );
});

test.each(["\\", "/", "<", ">", ":", '"', "?", "*", "|", "\u0000", "\n", "\u001f"])(
  "tecknet %j i en tagg blir _ i filnamnet",
  (tecken) => {
    expect(namnet({ titel: `Natt${tecken}Dag` })).toBe("Ture Turbot - Natt_Dag.mp3");
  },
);

test.each([
  { fall: "en inledande punkt blir _", artist: ".Ture", namn: "_Ture - Natt i Linköping.mp3" },
  {
    fall: "ett inledande bindestreck blir _",
    artist: "-Ture",
    namn: "_Ture - Natt i Linköping.mp3",
  },
  { fall: "inledande blanksteg tas bort", artist: "  Ture", namn: "Ture - Natt i Linköping.mp3" },
])("$fall", ({ artist, namn }) => {
  expect(namnet({ artist })).toBe(namn);
});

// Reglerna gäller namnet före ändelsen.
test.each([
  { fall: "en avslutande punkt", titel: "Natt.", namn: "Ture Turbot - Natt_.mp3" },
  { fall: "ett avslutande blanksteg", titel: "Natt ", namn: "Ture Turbot - Natt.mp3" },
])("$fall i titeln följer FR-008 före ändelsen", ({ titel, namn }) => {
  expect(namnet({ titel })).toBe(namn);
});

// "Ture Turbot - " och ".mp3" är 18 byte, så 237 av de 255 är kvar till titeln.
test.each([
  { fall: "ett namn på exakt 255 byte kortas inte", titel: "a".repeat(237), kvar: "a".repeat(237) },
  {
    fall: "ett namn på 256 byte kortas med ett tecken",
    titel: "a".repeat(238),
    kvar: "a".repeat(237),
  },
  { fall: "gränsen räknas i byte, inte i tecken", titel: "ö".repeat(200), kvar: "ö".repeat(118) },
  { fall: "ett tecken på fyra byte delas inte", titel: "🎵".repeat(100), kvar: "🎵".repeat(59) },
  {
    fall: "ett blanksteg sist i den kortade titeln tas bort",
    titel: `${"a".repeat(236)} dag`,
    kvar: "a".repeat(236),
  },
  {
    fall: "en punkt sist i den kortade titeln blir _",
    titel: `${"a".repeat(236)}.dag`,
    kvar: `${"a".repeat(236)}_`,
  },
])("$fall", ({ titel, kvar }) => {
  expect(namnet({ titel })).toBe(`Ture Turbot - ${kvar}.mp3`);
});

test("ett namn som inte ryms ens utan titeln ger inget filnamn", () => {
  expect(skapaFilnamn({ ...LATEN, artist: "a".repeat(300) })).toBeNull();
});

test.each([
  { namn: "natt.mp3", andelse: "mp3" },
  { namn: "NATT.MP3", andelse: "mp3" },
  { namn: "natt.remix.Flac", andelse: "flac" },
  { namn: "natt", andelse: "" },
])("filen $namn har ändelsen '$andelse'", ({ namn, andelse }) => {
  expect(andelsenUr(namn)).toBe(andelse);
});
