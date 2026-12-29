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

test.each([
  { fall: "efter artisten", artist: "Ture Turbot ", titel: "Natt" },
  { fall: "före titeln", artist: "Ture Turbot", titel: " Natt" },
  { fall: "runt båda", artist: "  Ture Turbot  ", titel: "  Natt  " },
])("blanksteg $fall tas bort innan namnet sätts ihop", ({ artist, titel }) => {
  expect(namnet({ artist, titel, andelse: "flac" })).toBe("Ture Turbot - Natt.flac");
});

test("artisten och titeln i NFD ger filnamnet i NFC", () => {
  const laten = { artist: "Björn".normalize("NFD"), titel: "Kväll".normalize("NFD") };

  expect(namnet(laten)).toBe("Björn - Kväll.mp3".normalize("NFC"));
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
  {
    fall: "gränsen räknas på namnet i NFC",
    titel: "ö".repeat(200).normalize("NFD"),
    kvar: "ö".repeat(118).normalize("NFC"),
  },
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

// " - " och ".mp3" är 7 byte, så en artist på 248 byte lämnar ingen plats till titeln.
test.each([
  { fall: "namnet inte ryms ens utan titeln", artist: "a".repeat(300), titel: "Natt" },
  { fall: "namnet ryms först utan titeln", artist: "a".repeat(248), titel: "Natt" },
  { fall: "titelns första tecken inte ryms", artist: "a".repeat(247), titel: "Ö" },
])("det blir inget filnamn när $fall", ({ artist, titel }) => {
  expect(skapaFilnamn({ ...LATEN, artist, titel })).toBeNull();
});

test("en titel som kortas till ett enda tecken ger ett filnamn", () => {
  const artist = "a".repeat(247);

  expect(namnet({ artist, titel: "Natt" })).toBe(`${artist} - N.mp3`);
});

test.each([
  { namn: "natt.mp3", andelse: "mp3" },
  { namn: "NATT.MP3", andelse: "mp3" },
  { namn: "natt.remix.Flac", andelse: "flac" },
  { namn: "natt", andelse: "" },
])("filen $namn har ändelsen '$andelse'", ({ namn, andelse }) => {
  expect(andelsenUr(namn)).toBe(andelse);
});
