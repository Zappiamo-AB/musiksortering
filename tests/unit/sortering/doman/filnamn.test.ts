// Filnamnet och ändelsen ur taggarna (T070, FR-008, FR-008a, R17 punkt 7 och 8).
import { expect, test } from "vitest";

import { andelsenUr, skapaFilnamn } from "../../../../src/sortering/doman/filnamn.ts";

const LATEN = { artister: ["Ture Turbot"], titel: "Natt i Linköping", andelse: "mp3" };

const namnet = (andrade: Partial<typeof LATEN>): string | undefined =>
  skapaFilnamn({ ...LATEN, ...andrade })?.namn;

test("filnamnet är artisten, titeln och ändelsen", () => {
  expect(skapaFilnamn(LATEN)).toEqual({
    namn: "Ture Turbot - Natt i Linköping.mp3",
    andelse: "mp3",
  });
});

test("hela artistfältet står kvar i filnamnet", () => {
  expect(namnet({ artister: ["Ture Turbot feat. Stig Spigg"], titel: "Kväll" })).toBe(
    "Ture Turbot feat. Stig Spigg - Kväll.mp3",
  );
});

test.each([
  { fall: "två värden", artister: ["Ture Turbot", "Stig Spigg"], forst: "Ture Turbot, Stig Spigg" },
  {
    fall: "tre värden",
    artister: ["Ture Turbot", "Stig Spigg", "Gun Gädda"],
    forst: "Ture Turbot, Stig Spigg, Gun Gädda",
  },
  {
    fall: "feat. i det första värdet",
    artister: ["Ture Turbot feat. Gun Gädda", "Stig Spigg"],
    forst: "Ture Turbot feat. Gun Gädda, Stig Spigg",
  },
  {
    fall: "ett kommatecken inne i ett värde",
    artister: ["Turbot, Ture", "Stig Spigg"],
    forst: "Turbot, Ture, Stig Spigg",
  },
  {
    fall: "blanksteg runt värdena",
    artister: [" Ture Turbot ", " Stig Spigg "],
    forst: "Ture Turbot, Stig Spigg",
  },
])("filnamnet har alla artistvärden med kommatecken emellan: $fall", ({ artister, forst }) => {
  expect(namnet({ artister, titel: "Natt" })).toBe(`${forst} - Natt.mp3`);
});

test.each(["\\", "/", "<", ">", ":", '"', "?", "*", "|", "\u0000", "\n", "\u001f"])(
  "tecknet %j i en tagg blir _ i filnamnet",
  (tecken) => {
    expect(namnet({ titel: `Natt${tecken}Dag` })).toBe("Ture Turbot - Natt_Dag.mp3");
  },
);

test.each([
  { fall: "en inledande punkt blir _", artister: [".Ture"], namn: "_Ture - Natt i Linköping.mp3" },
  {
    fall: "ett inledande bindestreck blir _",
    artister: ["-Ture"],
    namn: "_Ture - Natt i Linköping.mp3",
  },
  {
    fall: "inledande blanksteg tas bort",
    artister: ["  Ture"],
    namn: "Ture - Natt i Linköping.mp3",
  },
])("$fall", ({ artister, namn }) => {
  expect(namnet({ artister })).toBe(namn);
});

// Reglerna gäller namnet före ändelsen.
test.each([
  { fall: "en avslutande punkt", titel: "Natt.", namn: "Ture Turbot - Natt_.mp3" },
  { fall: "ett avslutande blanksteg", titel: "Natt ", namn: "Ture Turbot - Natt.mp3" },
])("$fall i titeln följer FR-008 före ändelsen", ({ titel, namn }) => {
  expect(namnet({ titel })).toBe(namn);
});

test.each([
  { fall: "efter artisten", artister: ["Ture Turbot "], titel: "Natt" },
  { fall: "före titeln", artister: ["Ture Turbot"], titel: " Natt" },
  { fall: "runt båda", artister: ["  Ture Turbot  "], titel: "  Natt  " },
])("blanksteg $fall tas bort innan namnet sätts ihop", ({ artister, titel }) => {
  expect(namnet({ artister, titel, andelse: "flac" })).toBe("Ture Turbot - Natt.flac");
});

test("artisten och titeln i NFD ger filnamnet i NFC", () => {
  const laten = { artister: ["Björn".normalize("NFD")], titel: "Kväll".normalize("NFD") };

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
  { fall: "namnet inte ryms ens utan titeln", artister: ["a".repeat(300)], titel: "Natt" },
  { fall: "namnet ryms först utan titeln", artister: ["a".repeat(248)], titel: "Natt" },
  { fall: "titelns första tecken inte ryms", artister: ["a".repeat(247)], titel: "Ö" },
])("det blir inget filnamn när $fall", ({ artister, titel }) => {
  expect(skapaFilnamn({ ...LATEN, artister, titel })).toBeNull();
});

// "Ture Turbot, ", 200 tecken, " - " och ".mp3" är 220 byte, så 35 är kvar till titeln.
test("titeln kortas när artisterna är många, och alla artister står kvar", () => {
  const artister = ["Ture Turbot", "a".repeat(200)];

  expect(namnet({ artister, titel: "b".repeat(100) })).toBe(
    `Ture Turbot, ${"a".repeat(200)} - ${"b".repeat(35)}.mp3`,
  );
});

test("det blir inget filnamn när artisterna är så många att titeln inte ryms", () => {
  const artister = Array.from({ length: 30 }, (_, nummer) => `Artist ${nummer.toString()}`);

  expect(skapaFilnamn({ ...LATEN, artister })).toBeNull();
});

test("en titel som kortas till ett enda tecken ger ett filnamn", () => {
  const artist = "a".repeat(247);

  expect(namnet({ artister: [artist], titel: "Natt" })).toBe(`${artist} - N.mp3`);
});

test.each([
  { namn: "natt.mp3", andelse: "mp3" },
  { namn: "NATT.MP3", andelse: "mp3" },
  { namn: "natt.remix.Flac", andelse: "flac" },
  { namn: "natt", andelse: "" },
])("filen $namn har ändelsen '$andelse'", ({ namn, andelse }) => {
  expect(andelsenUr(namn)).toBe(andelse);
});
