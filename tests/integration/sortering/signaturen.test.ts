// Genreredigerarens signatur läst ur påhittade ljudfiler (T219, FR-016b, FR-007 och R26 punkt 1–3 i
// specs/002-sortering). Signaturerna kommer ur facit och räknas aldrig ut här.
import { expect, test } from "vitest";

import { skapaTagglasare } from "../../../src/sortering/adaptrar/taggar.ts";
import { GENREFACIT, signaturen } from "../../hjalp/genrefacit.ts";
import { ljudfil, LJUDFORMATEN, type Ljudfilen, type Ljudformat } from "../../hjalp/ljudfiler.ts";

const GENREN = "1 HOUSE ORKESTER";
const LATEN = { genre: GENREN, artist: "Ture Turbot", titel: "Natt" };
const SIGNERADE = { ...LATEN, signatur: signaturen(GENREN) };

const lasTaggarna = (format: Ljudformat, filen: Ljudfilen) => {
  const innehall = ljudfil(format, filen);
  const lasaren = skapaTagglasare({
    lasIntervall: (_id, start, slut) =>
      Promise.resolve(new Uint8Array(innehall.subarray(start, slut + 1))),
  });
  return lasaren.las({ id: "pahittat-id", namn: `natt.${format}`, storlek: innehall.length });
};

test.each(LJUDFORMATEN)(
  "en giltig signatur i %s gör genren signerad, och inget mer",
  async (format) => {
    expect(await lasTaggarna(format, { egen: SIGNERADE })).toEqual({
      genrer: [GENREN],
      artister: ["Ture Turbot"],
      titel: "Natt",
      signerad: true,
    });
  },
);

test.each(LJUDFORMATEN)("en signatur för en annan genretagg i %s gäller inte", async (format) => {
  const egen = { ...SIGNERADE, genre: "1 HOUSE ORKESTRER" };

  expect(await lasTaggarna(format, { egen })).toMatchObject({ signerad: false });
});

test("signaturen räknas på taggen som den står, så fler blanksteg gör den ogiltig", async () => {
  const egen = { ...SIGNERADE, genre: "1  HOUSE   ORKESTER" };

  expect(await lasTaggarna("mp3", { egen })).toMatchObject({ signerad: false });
});

test("en giltig signatur läses ur ID3v2.4", async () => {
  expect(await lasTaggarna("mp3", { id3version: 4, egen: SIGNERADE })).toMatchObject({
    signerad: true,
  });
});

test.each(GENREFACIT.signaturer)(
  "signaturen i facit gäller för '$genretagg'",
  async ({ genretagg, signatur }) => {
    const egen = { ...LATEN, genre: genretagg, signatur };

    expect(await lasTaggarna("flac", { egen })).toMatchObject({ signerad: true });
  },
);

test.each([
  { fall: "när bara skiftläget skiljer", signatur: signaturen("1 house orkester") },
  { fall: "utan v1 före kontrollsumman", signatur: signaturen(GENREN).slice("v1:".length) },
  { fall: "med en annan version", signatur: signaturen(GENREN).replace("v1:", "v2:") },
  { fall: "när den är tom", signatur: "" },
])("signaturen gäller inte $fall", async ({ signatur }) => {
  expect(await lasTaggarna("mp3", { egen: { ...LATEN, signatur } })).toMatchObject({
    signerad: false,
  });
});

test.each([
  { genre: [GENREN, "Pop"], signerad: true },
  { genre: ["Pop", GENREN], signerad: false },
])("med genrerna $genre gäller signaturen den första: $signerad", async ({ genre, signerad }) => {
  expect(await lasTaggarna("flac", { egen: { ...SIGNERADE, genre } })).toMatchObject({ signerad });
});

// Den första taggens genre gäller (FR-007a), och signaturen i den andra hör till en annan genre.
test("en signatur för genren i den andra ID3v2-taggen gör inte den första signerad", async () => {
  const filen: Ljudfilen = {
    egen: { ...LATEN, genre: "1 HOUSE ORKESTRER" },
    id3version: 3,
    flerId3v2: [{ id3version: 4, falten: SIGNERADE }],
  };

  expect(await lasTaggarna("mp3", filen)).toMatchObject({
    genrer: ["1 HOUSE ORKESTRER"],
    signerad: false,
  });
});

test("en fil utan genretagg är inte signerad, fast signaturen finns", async () => {
  const { artist, titel, signatur } = SIGNERADE;

  expect(await lasTaggarna("mp3", { egen: { artist, titel, signatur } })).toMatchObject({
    genrer: [],
    signerad: false,
  });
});
