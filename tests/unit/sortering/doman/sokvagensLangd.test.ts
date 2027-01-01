// Sökvägen från och med Sorterat/ är högst 140 tecken, och titeln kortas när den annars blir längre
// (T197 och T201, FR-008b, R17 punkt 7). Gränsen 255 byte för filnamnet prövas i filnamn.test.ts.
import { expect, test } from "vitest";

import { nyckeln, skapaSorteringsplats } from "../../../../src/sortering/doman/sorteringsplats.ts";

const HOUSE = { namn: "House" };
const PUNK = { namn: "Radio/Punk" };
const LATEN = { artister: ["Ture Turbot"], titel: "Natt", andelse: "mp3" };
const TVA_ARTISTER = ["Ture Turbot", "Stig Spigg"];

/** Hela sökvägen till låtens plats, eller null när låten inte har någon plats. */
const sokvagen = (andrade: Partial<typeof LATEN>, genre = HOUSE): string | null => {
  const plats = skapaSorteringsplats(genre, { ...LATEN, ...andrade });
  return plats === null ? null : `Sorterat/${nyckeln(plats)}`;
};

// "Sorterat/House/" är 15 tecken, "Ture Turbot - " är 14 och ".mp3" är 4.
test.each([
  { tecken: 139, titel: "a".repeat(106) },
  { tecken: 140, titel: "a".repeat(107) },
])("titeln kortas inte när sökvägen är $tecken tecken", ({ tecken, titel }) => {
  const vantad = `Sorterat/House/Ture Turbot - ${titel}.mp3`;

  expect(vantad).toHaveLength(tecken);
  expect(sokvagen({ titel })).toBe(vantad);
});

// Med artisten är 107 tecken kvar till titeln.
test.each([
  { fall: "141 tecken kortas med ett", titel: "a".repeat(108), kvar: "a".repeat(107) },
  { fall: "mycket längre kortas till 140", titel: "a".repeat(400), kvar: "a".repeat(107) },
  {
    fall: "för lång kortas utan att ett tecken delas",
    titel: "🎵".repeat(54),
    kvar: "🎵".repeat(53),
  },
  {
    fall: "för lång i NFD kortas efter längden i NFC",
    titel: "ö".repeat(108).normalize("NFD"),
    kvar: "ö".repeat(107).normalize("NFC"),
  },
  {
    fall: "för lång kortas till ett blanksteg, som tas bort",
    titel: `${"a".repeat(106)} dag`,
    kvar: "a".repeat(106),
  },
  {
    fall: "för lång kortas till en punkt, som blir _",
    titel: `${"a".repeat(106)}.dag`,
    kvar: `${"a".repeat(106)}_`,
  },
])("titeln i en sökväg som är $fall, och artisten står kvar", ({ titel, kvar }) => {
  expect(sokvagen({ titel })).toBe(`Sorterat/House/Ture Turbot - ${kvar}.mp3`);
});

// "Sorterat/Radio/Punk/" är 20 tecken.
test.each([
  { fall: "ryms", titel: "a".repeat(102) },
  { fall: "kortas", titel: "a".repeat(103) },
])("undermappen i genren räknas i sökvägen: titeln $fall", ({ titel }) => {
  expect(sokvagen({ titel }, PUNK)).toBe(
    `Sorterat/Radio/Punk/Ture Turbot - ${"a".repeat(102)}.mp3`,
  );
});

test.each([
  { fall: "ryms", titel: "a".repeat(106) },
  { fall: "kortas", titel: "a".repeat(107) },
])("ändelsens längd räknas i sökvägen: titeln $fall", ({ titel }) => {
  expect(sokvagen({ titel, andelse: "flac" })).toBe(
    `Sorterat/House/Ture Turbot - ${"a".repeat(106)}.flac`,
  );
});

// "Björn - " är 8 tecken i NFC, så 113 är kvar till titeln.
test.each([
  { fall: "140 tecken", titel: "ö".repeat(113) },
  { fall: "141 tecken", titel: "ö".repeat(114) },
])("tecknen i en sökväg på $fall räknas i NFC när taggarna är i NFD", ({ titel }) => {
  const laten = { artister: ["Björn".normalize("NFD")], titel: titel.normalize("NFD") };

  expect(sokvagen(laten)).toBe(`Sorterat/House/Björn - ${"ö".repeat(113)}.mp3`.normalize("NFC"));
});

// "Ture Turbot, Stig Spigg - " är 26 tecken, så 95 är kvar till titeln.
test.each([
  { fall: "140 tecken", titel: "a".repeat(95) },
  { fall: "141 tecken", titel: "a".repeat(96) },
])("alla artister står kvar i filnamnet när sökvägen är $fall", ({ titel }) => {
  expect(sokvagen({ artister: TVA_ARTISTER, titel })).toBe(
    `Sorterat/House/Ture Turbot, Stig Spigg - ${"a".repeat(95)}.mp3`,
  );
});

// "Sorterat/House/", 117 tecken, " - " och ".mp3" är 139 tecken.
test("artisten kortas inte, och titeln kan kortas till ett enda tecken", () => {
  const artist = "a".repeat(117);

  expect(sokvagen({ artister: [artist] })).toBe(`Sorterat/House/${artist} - N.mp3`);
});

test.each([
  { fall: "artisten fyller sökvägen", artist: "a".repeat(118), titel: "Natt" },
  { fall: "artisten är längre än sökvägen", artist: "a".repeat(300), titel: "Natt" },
  { fall: "titelns första tecken inte ryms", artist: "a".repeat(117), titel: "🎵" },
])("låten har ingen plats när $fall", ({ artist, titel }) => {
  expect(sokvagen({ artister: [artist], titel })).toBeNull();
});
