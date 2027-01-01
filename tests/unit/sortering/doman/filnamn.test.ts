// Filnamnet och ändelsen ur taggarna (T070 och T201, FR-008, FR-008a, R17 punkt 7 och 8). Filnamnet
// prövas genom sorteringsplatsen. Gränsen för hela sökvägen prövas i sokvagensLangd.test.ts.
import { expect, test } from "vitest";

import { andelsenUr } from "../../../../src/sortering/doman/filnamn.ts";
import { skapaSorteringsplats } from "../../../../src/sortering/doman/sorteringsplats.ts";

const LATEN = { artister: ["Ture Turbot"], titel: "Natt i Linköping", andelse: "mp3" };

/** Filnamnet på låtens plats, eller undefined när låten inte har någon plats. */
const namnet = (andrade: Partial<typeof LATEN>): string | undefined =>
  skapaSorteringsplats({ namn: "House" }, { ...LATEN, ...andrade })?.filnamn.namn;

test("filnamnet är artisten, titeln och ändelsen", () => {
  expect(namnet({})).toBe("Ture Turbot - Natt i Linköping.mp3");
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

// "あ" och "が" är 3 byte i UTF-8, så namnet når 255 byte innan sökvägen når 140 tecken.
// "Ture Turbot - " och ".mp3" är 18 byte, så 237 av de 255 är kvar till titeln.
test.each([
  { fall: "ett namn på exakt 255 byte kortas inte", titel: "あ".repeat(79), kvar: "あ".repeat(79) },
  { fall: "ett namn på 258 byte kortas", titel: "あ".repeat(80), kvar: "あ".repeat(79) },
  {
    fall: "gränsen räknas på namnet i NFC",
    titel: "が".repeat(80).normalize("NFD"),
    kvar: "が".repeat(79).normalize("NFC"),
  },
  {
    fall: "ett tecken på tre byte delas inte",
    titel: `a${"あ".repeat(79)}`,
    kvar: `a${"あ".repeat(78)}`,
  },
  {
    fall: "ett blanksteg sist i den kortade titeln tas bort",
    titel: `${"あ".repeat(78)}aa dag`,
    kvar: `${"あ".repeat(78)}aa`,
  },
  {
    fall: "en punkt sist i den kortade titeln blir _",
    titel: `${"あ".repeat(78)}aa.dag`,
    kvar: `${"あ".repeat(78)}aa_`,
  },
])("$fall", ({ titel, kvar }) => {
  expect(namnet({ titel })).toBe(`Ture Turbot - ${kvar}.mp3`);
});

// " - " och ".mp3" är 7 byte, så en artist på 248 byte lämnar ingen plats till titeln.
const PA_247_BYTE = `${"あ".repeat(82)}a`;

test.each([
  { fall: "namnet inte ryms ens utan titeln", artist: "あ".repeat(90), titel: "Natt" },
  { fall: "namnet ryms först utan titeln", artist: `${PA_247_BYTE}a`, titel: "Natt" },
  { fall: "titelns första tecken inte ryms", artist: PA_247_BYTE, titel: "Ö" },
])("det blir inget filnamn när $fall, fast sökvägen är kort", ({ artist, titel }) => {
  expect(namnet({ artister: [artist], titel })).toBeUndefined();
});

test("en titel som kortas till ett enda tecken ger ett filnamn", () => {
  expect(namnet({ artister: [PA_247_BYTE], titel: "Natt" })).toBe(`${PA_247_BYTE} - N.mp3`);
});

// "Ture Turbot, ", 70 tecken på 3 byte, " - " och ".mp3" är 230 byte, så 25 är kvar till titeln.
test("titeln kortas när artisterna är många byte, och alla artister står kvar", () => {
  const artister = ["Ture Turbot", "あ".repeat(70)];

  expect(namnet({ artister, titel: "b".repeat(30) })).toBe(
    `Ture Turbot, ${"あ".repeat(70)} - ${"b".repeat(25)}.mp3`,
  );
});

test.each([
  { namn: "natt.mp3", andelse: "mp3" },
  { namn: "NATT.MP3", andelse: "mp3" },
  { namn: "natt.remix.Flac", andelse: "flac" },
  { namn: "natt", andelse: "" },
])("filen $namn har ändelsen '$andelse'", ({ namn, andelse }) => {
  expect(andelsenUr(namn)).toBe(andelse);
});
