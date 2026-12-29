// Vilken tagg som gäller och vad som räknas som saknat (T070, R17 punkt 2, data-model.md `Taggar`).
import { expect, test } from "vitest";

import { gallandeTaggar } from "../../../../src/sortering/doman/taggar.ts";

const EGNA = { genrer: ["House"], artist: "Ture Turbot", titel: "Natt i Linköping" };
const ANDRA = { genrer: ["Pop"], artist: "Stig Spigg", titel: "Kväll" };
const TOMMA = { genrer: [], artist: null, titel: null };

test.each([
  { andelse: "mp3", egen: "id3v2" },
  { andelse: "aac", egen: "id3v2" },
  { andelse: "aif", egen: "id3v2" },
  { andelse: "aiff", egen: "id3v2" },
  { andelse: "wav", egen: "id3v2" },
  { andelse: "flac", egen: "vorbis" },
  { andelse: "ogg", egen: "vorbis" },
  { andelse: "m4a", egen: "ilst" },
])("$egen är formatets egen tagg i $andelse och gäller före ID3v1", ({ andelse, egen }) => {
  expect(gallandeTaggar(andelse, { id3v1: ANDRA, [egen]: EGNA })).toEqual(EGNA);
});

test("formatets egen tagg gäller före RIFF INFO", () => {
  expect(gallandeTaggar("wav", { riffInfo: ANDRA, id3v2: EGNA })).toEqual(EGNA);
});

test.each([
  { andelse: "mp3", reserv: "id3v1" },
  { andelse: "wav", reserv: "riffInfo" },
])("$reserv gäller i $andelse när filen saknar den egna taggen helt", ({ andelse, reserv }) => {
  expect(gallandeTaggar(andelse, { [reserv]: ANDRA })).toEqual(ANDRA);
});

test("ett tomt fält i ID3v2 fylls inte från ID3v1", () => {
  const id3v2 = { ...EGNA, titel: "" };

  expect(gallandeTaggar("mp3", { id3v1: ANDRA, id3v2 })).toEqual({ ...EGNA, titel: null });
});

test("en fil utan taggar saknar alla tre fälten", () => {
  expect(gallandeTaggar("mp3", {})).toEqual(TOMMA);
});

test("ett fält med bara blanksteg räknas som saknat", () => {
  const id3v2 = { genrer: ["  "], artist: " ", titel: "\t" };

  expect(gallandeTaggar("mp3", { id3v2 })).toEqual(TOMMA);
});

test("flera värden i genrefältet behålls i filens ordning, som de står i filen", () => {
  const id3v2 = { ...EGNA, genrer: ["house ", "Pop"] };

  expect(gallandeTaggar("mp3", { id3v2 }).genrer).toEqual(["house ", "Pop"]);
});
