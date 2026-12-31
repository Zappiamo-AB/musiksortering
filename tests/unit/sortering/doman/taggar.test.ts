// Vilken tagg som gäller och vad som räknas som saknat (T070, R17 punkt 2, data-model.md `Taggar`),
// också när filen har flera ID3v2-taggar (T205, FR-007a).
import { expect, test } from "vitest";

import { forstaVardena, gallandeTaggar } from "../../../../src/sortering/doman/taggar.ts";

const EGNA = { genrer: ["House"], artister: ["Ture Turbot"], titel: "Natt i Linköping" };
const ANDRA = { genrer: ["Pop"], artister: ["Stig Spigg"], titel: "Kväll" };
const TOMMA = { genrer: [], artister: [], titel: null };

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
  const id3v2 = { genrer: ["  "], artister: [" ", ""], titel: "\t" };

  expect(gallandeTaggar("mp3", { id3v2 })).toEqual(TOMMA);
});

test("flera värden i genrefältet behålls i filens ordning, som de står i filen", () => {
  const id3v2 = { ...EGNA, genrer: ["house ", "Pop"] };

  expect(gallandeTaggar("mp3", { id3v2 }).genrer).toEqual(["house ", "Pop"]);
});

test.each([
  {
    fall: "i filens ordning, som de står i filen",
    artister: ["Ture Turbot", "Gädda, Gun ", "Stig Spigg"],
    kvar: ["Ture Turbot", "Gädda, Gun ", "Stig Spigg"],
  },
  { fall: "utan tomma värden", artister: ["", "Stig Spigg", " "], kvar: ["Stig Spigg"] },
  {
    fall: "utan upprepade värden",
    artister: ["Ture Turbot", "Stig Spigg", "Ture Turbot"],
    kvar: ["Ture Turbot", "Stig Spigg"],
  },
  {
    fall: "med det första av två som bara skiljer i blanksteg",
    artister: ["Ture Turbot ", "Ture Turbot", " Ture Turbot"],
    kvar: ["Ture Turbot "],
  },
  {
    fall: "med det första när NFD kommer före NFC",
    artister: ["Björn".normalize("NFD"), "Björn".normalize("NFC")],
    kvar: ["Björn".normalize("NFD")],
  },
  {
    fall: "med det första när NFC kommer före NFD",
    artister: ["Björn".normalize("NFC"), "Björn".normalize("NFD")],
    kvar: ["Björn".normalize("NFC")],
  },
  {
    fall: "när de bara skiljer i skiftläge",
    artister: ["Ture Turbot", "ture turbot"],
    kvar: ["Ture Turbot", "ture turbot"],
  },
])("artistvärdena behålls $fall", ({ artister, kvar }) => {
  expect(gallandeTaggar("flac", { vorbis: { ...EGNA, artister } }).artister).toEqual(kvar);
});

// Tabellen i specens Clarifications (FR-007a).
test("den första taggen gäller, och fälten som saknas där hämtas ur nästa", () => {
  const forsta = { genrer: ["2 RADIO ROCK"], artister: [], titel: "Natt" };
  const andra = { genrer: [], artister: ["Ture Turbot"], titel: "Dag" };

  expect(forstaVardena([forsta, andra])).toEqual({
    genrer: ["2 RADIO ROCK"],
    artister: ["Ture Turbot"],
    titel: "Natt",
  });
});

test.each([
  { fallet: "saknas", forsta: TOMMA },
  { fallet: "är tomt", forsta: { genrer: [""], artister: [""], titel: "" } },
  { fallet: "har bara blanksteg", forsta: { genrer: ["  "], artister: [" ", ""], titel: "\t" } },
])("ett fält som $fallet i den första taggen hämtas ur nästa", ({ forsta }) => {
  expect(forstaVardena([forsta, EGNA])).toEqual(EGNA);
});

test("ett fält som saknas i de två första taggarna hämtas ur den tredje", () => {
  const andra = { ...TOMMA, titel: "Kväll" };

  expect(forstaVardena([TOMMA, andra, EGNA])).toEqual({ ...EGNA, titel: "Kväll" });
});

test("en ensam tagg ger sina egna värden", () => {
  expect(forstaVardena([EGNA])).toEqual(EGNA);
});

test("flera taggar som alla har fälten ger den förstas, och värden läggs aldrig ihop", () => {
  const forsta = { genrer: ["House", "Disco"], artister: ["Ture Turbot", "Gun"], titel: "Natt" };

  expect(forstaVardena([forsta, ANDRA])).toEqual(forsta);
});

test("artisterna hämtas alla ur nästa tagg, i dess ordning, när den första saknar artist", () => {
  const andra = { ...ANDRA, artister: ["Stig Spigg", "Ture Turbot"] };

  expect(forstaVardena([{ ...EGNA, artister: [] }, andra])).toEqual({
    ...EGNA,
    artister: ["Stig Spigg", "Ture Turbot"],
  });
});

test("ett fält med ett tomt värde före ett riktigt finns, och hämtas inte ur nästa", () => {
  const forsta = { genrer: ["", "House"], artister: [" ", "Ture Turbot"], titel: "Natt" };

  const id3v2 = forstaVardena([forsta, ANDRA]);

  expect(gallandeTaggar("mp3", { id3v2 })).toEqual({
    genrer: ["House"],
    artister: ["Ture Turbot"],
    titel: "Natt",
  });
});
