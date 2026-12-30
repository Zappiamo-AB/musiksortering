// Sökvägen från och med Sorterat/ är högst 140 tecken (T197, FR-008b och FR-014, R17 punkt 7).
import { expect, test } from "vitest";

import { nyckeln, skapaSorteringsplats } from "../../../../src/sortering/doman/sorteringsplats.ts";

const HOUSE = { namn: "House" };
const PUNK = { namn: "Övriga genrer/Punk" };
const LATEN = { artister: ["Ture Turbot"], titel: "Natt", andelse: "mp3" };
const TVA_ARTISTER = ["Ture Turbot", "Stig Spigg"];

/** Hela sökvägen till låtens plats, eller null när låten inte har någon plats. */
const sokvagen = (andrade: Partial<typeof LATEN>, genre = HOUSE): string | null => {
  const plats = skapaSorteringsplats(genre, { ...LATEN, ...andrade });
  return plats === null ? null : `Sorterat/${nyckeln(plats)}`;
};

// "Sorterat/House/Ture Turbot/" är 27 tecken, "Ture Turbot - " är 14 och ".mp3" är 4.
test.each([
  { tecken: 139, titel: "a".repeat(94) },
  { tecken: 140, titel: "a".repeat(95) },
])("artisten står kvar i filnamnet när sökvägen är $tecken tecken", ({ tecken, titel }) => {
  const vantad = `Sorterat/House/Ture Turbot/Ture Turbot - ${titel}.mp3`;

  expect(vantad).toHaveLength(tecken);
  expect(sokvagen({ titel })).toBe(vantad);
});

test.each([
  { fall: "141 tecken med artisten", titel: "a".repeat(96), tecken: 127 },
  { fall: "139 tecken utan artisten", titel: "a".repeat(108), tecken: 139 },
  { fall: "140 tecken utan artisten", titel: "a".repeat(109), tecken: 140 },
])("artisten utelämnas och titeln står kvar när sökvägen är $fall", ({ titel, tecken }) => {
  const vantad = `Sorterat/House/Ture Turbot/${titel}.mp3`;

  expect(vantad).toHaveLength(tecken);
  expect(sokvagen({ titel })).toBe(vantad);
});

// Utan artisten är 109 tecken kvar till titeln.
test.each([
  { fall: "141 tecken kortas med ett", titel: "a".repeat(110), kvar: "a".repeat(109) },
  { fall: "mycket längre kortas till 140", titel: "a".repeat(400), kvar: "a".repeat(109) },
  {
    fall: "för lång kortas utan att ett tecken delas",
    titel: "🎵".repeat(55),
    kvar: "🎵".repeat(54),
  },
  {
    fall: "för lång i NFD kortas efter längden i NFC",
    titel: "ö".repeat(110).normalize("NFD"),
    kvar: "ö".repeat(109).normalize("NFC"),
  },
  {
    fall: "för lång kortas till ett blanksteg, som tas bort",
    titel: `${"a".repeat(108)} dag`,
    kvar: "a".repeat(108),
  },
  {
    fall: "för lång kortas till en punkt, som blir _",
    titel: `${"a".repeat(108)}.dag`,
    kvar: `${"a".repeat(108)}_`,
  },
])("en sökväg som utan artisten är $fall", ({ titel, kvar }) => {
  expect(sokvagen({ titel })).toBe(`Sorterat/House/Ture Turbot/${kvar}.mp3`);
});

test.each([
  { fall: "en inledande punkt", titel: `.${"a".repeat(99)}` },
  { fall: "ett inledande bindestreck", titel: `-${"a".repeat(99)}` },
])("$fall i titeln blir _ när artisten har utelämnats", ({ titel }) => {
  expect(sokvagen({ titel })).toBe(`Sorterat/House/Ture Turbot/_${"a".repeat(99)}.mp3`);
});

// "Sorterat/Övriga genrer/Punk/Ture Turbot/" är 40 tecken.
test.each([
  { fall: "ryms med artisten", titel: "a".repeat(82), namn: `Ture Turbot - ${"a".repeat(82)}` },
  { fall: "ryms utan artisten", titel: "a".repeat(83), namn: "a".repeat(83) },
  { fall: "ryms precis utan artisten", titel: "a".repeat(96), namn: "a".repeat(96) },
  { fall: "kortas", titel: "a".repeat(97), namn: "a".repeat(96) },
])("undermappen i genren räknas i sökvägen: titeln $fall", ({ titel, namn }) => {
  expect(sokvagen({ titel }, PUNK)).toBe(`Sorterat/Övriga genrer/Punk/Ture Turbot/${namn}.mp3`);
});

test.each([
  { fall: "ryms med artisten", titel: "a".repeat(94), namn: `Ture Turbot - ${"a".repeat(94)}` },
  { fall: "ryms utan artisten", titel: "a".repeat(95), namn: "a".repeat(95) },
  { fall: "kortas", titel: "a".repeat(109), namn: "a".repeat(108) },
])("ändelsens längd räknas i sökvägen: titeln $fall", ({ titel, namn }) => {
  expect(sokvagen({ titel, andelse: "flac" })).toBe(`Sorterat/House/Ture Turbot/${namn}.flac`);
});

// "Sorterat/House/Björn/" är 21 tecken i NFC, och "Björn - " är 8.
test.each([
  { fall: "140 tecken", titel: "ö".repeat(107), namn: `Björn - ${"ö".repeat(107)}` },
  { fall: "141 tecken", titel: "ö".repeat(108), namn: "ö".repeat(108) },
])("tecknen i en sökväg på $fall räknas i NFC när taggarna är i NFD", ({ titel, namn }) => {
  const laten = { artister: ["Björn".normalize("NFD")], titel: titel.normalize("NFD") };

  expect(sokvagen(laten)).toBe(`Sorterat/House/Björn/${namn}.mp3`.normalize("NFC"));
});

// "Ture Turbot, Stig Spigg - " är 26 tecken.
test.each([
  { fall: "alla står kvar vid 140 tecken", langd: 83, forst: "Ture Turbot, Stig Spigg - " },
  { fall: "alla utelämnas vid 141 tecken", langd: 84, forst: "" },
])("flera artistvärden: $fall", ({ langd, forst }) => {
  const titel = "a".repeat(langd);

  expect(sokvagen({ artister: TVA_ARTISTER, titel })).toBe(
    `Sorterat/House/Ture Turbot/${forst}${titel}.mp3`,
  );
});

// Ett tecken som "あ" är 3 byte i UTF-8, så namnet når 255 byte före sökvägen når 140 tecken.
test.each([
  {
    fall: "med artisten",
    artister: ["Ture Turbot"],
    titel: "あ".repeat(90),
    namn: `Ture Turbot - ${"あ".repeat(79)}`,
  },
  {
    fall: "utan artisten",
    artister: ["Ture Turbot", "a".repeat(60)],
    titel: "あ".repeat(100),
    namn: "あ".repeat(83),
  },
])("filnamnet $fall är högst 255 byte också när sökvägen ryms", ({ artister, titel, namn }) => {
  expect(sokvagen({ artister, titel })).toBe(`Sorterat/House/Ture Turbot/${namn}.mp3`);
});

// "Sorterat/House/", artistmappen på 119 tecken, "/" och ".mp3" är 139 tecken.
test("artistmappen kortas inte, och titeln kan kortas till ett enda tecken", () => {
  const artist = "a".repeat(119);

  expect(sokvagen({ artister: [artist] })).toBe(`Sorterat/House/${artist}/N.mp3`);
});

test.each([
  { fall: "artistmappen fyller sökvägen", artist: "a".repeat(120), titel: "Natt" },
  { fall: "titelns första tecken inte ryms", artist: "a".repeat(119), titel: "🎵" },
])("låten har ingen plats när $fall", ({ artist, titel }) => {
  expect(sokvagen({ artister: [artist], titel })).toBeNull();
});
