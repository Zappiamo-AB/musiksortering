// Konfigurationens kontroll (T073, R20 punkt 3, specs/002-sortering/contracts/konfiguration.md).
import { expect, test } from "vitest";

import { kontrolleraKonfigurationen } from "../../../../src/sortering/doman/konfiguration.ts";
import { GENRER, INSTALLNINGAR, KONFIGURATION } from "../../../hjalp/sortering.ts";

const medGenrer = (genrer: unknown) =>
  kontrolleraKonfigurationen({ genrer, installningar: INSTALLNINGAR });

const medInstallningar = (installningar: unknown) =>
  kontrolleraKonfigurationen({ genrer: GENRER, installningar });

const medRegler = (...regler: unknown[]) => medGenrer({ ...GENRER, regler });

/** Ett enda fel, som nämner det som är fel. */
const ettFelOm = (kannetecken: string) => ({
  giltig: false,
  fel: [expect.stringContaining(kannetecken) as unknown],
});

test("konfigurationen i kontraktet godkänns", () => {
  expect(medGenrer(GENRER)).toEqual({ giltig: true, konfiguration: KONFIGURATION });
});

test("en regel som pekar på en genre i listan godkänns", () => {
  expect(medRegler({ tagg: "Nu Disco", genre: "Disco" })).toMatchObject({ giltig: true });
});

test.each([
  { fall: "utanför listan", genre: "Techno" },
  { fall: "som inte är skriven som i listan", genre: "disco" },
])("en regel som pekar på en genre $fall underkänns", ({ genre }) => {
  expect(medRegler({ tagg: "Nu Disco", genre })).toEqual(ettFelOm(genre));
});

test("två regler för samma tagg efter normaliseringen underkänns", () => {
  const svaret = medRegler(
    { tagg: "Nu Disco", genre: "Disco" },
    { tagg: "nu disco ", genre: "House" },
  );

  expect(svaret).toEqual(ettFelOm("nu disco"));
});

test.each(["Pop", " pop"])(
  "en regel för taggen '%s', som är en genre i listan, underkänns",
  (tagg) => {
    expect(medRegler({ tagg, genre: "Disco" })).toEqual(ettFelOm(tagg));
  },
);

test("en genre som står två gånger efter normaliseringen underkänns", () => {
  expect(medGenrer({ genrer: ["House", "house"], regler: [] })).toEqual(ettFelOm("house"));
});

test.each(["Drum:Bass", ".Pop", "Pop.", "-Pop", " Pop"])(
  "genren '%s', som FR-008 skulle ändra, underkänns",
  (genre) => {
    expect(medGenrer({ genrer: [genre], regler: [] })).toEqual(ettFelOm(genre));
  },
);

const MED_UNDERMAPPAR = ["House", "Folkligt/Polka", "Folkligt/Hambo"];

test("genrer i undermappar godkänns, också flera i samma mapp och som mål för en regel", () => {
  const regler = [{ tagg: "Mazurka", genre: "Folkligt/Polka" }];

  expect(medGenrer({ genrer: MED_UNDERMAPPAR, regler })).toMatchObject({ giltig: true });
});

/** Felen när genren läggs till i en lista med giltiga undermappar. */
const felenMed = (genre: string): readonly string[] => {
  const svaret = medGenrer({ genrer: [...MED_UNDERMAPPAR, genre], regler: [] });
  return svaret.giltig ? [] : svaret.fel;
};

test.each([
  { fall: "har fler än ett snedstreck", genre: "Övrigt/Gammalt/Vals" },
  { fall: "har en tom yttre del", genre: "/Vals" },
  { fall: "har en tom inre del", genre: "Övrigt/" },
  { fall: "har en yttre del som FR-008 skulle ändra", genre: "Övrigt./Vals" },
  { fall: "har en inre del som FR-008 skulle ändra", genre: "Övrigt/.Vals" },
  { fall: "har ett blanksteg efter snedstrecket", genre: "Övrigt/ Vals" },
  { fall: "står två gånger efter normaliseringen", genre: "folkligt/polka" },
])("bara genren som $fall underkänns: '$genre'", ({ genre }) => {
  const felen = felenMed(genre);

  expect(felen).not.toEqual([]);
  expect(felen).toEqual(felen.map(() => expect.stringContaining(genre) as unknown));
});

test.each([
  { fall: "en undermapp i genren House", genre: "House/Vals" },
  { fall: "den yttre mappen för andra genrer", genre: "Folkligt" },
])("genren '$genre', som är $fall, godkänns", ({ genre }) => {
  expect(felenMed(genre)).toEqual([]);
});

test.each([
  { fall: "än i de andra undermapparna", genre: "folkligt/Vals" },
  { fall: "än genren House", genre: "house/Vals" },
  { fall: "när genren själv är den yttre mappen", genre: "folkligt" },
])("en yttre mapp som skrivs med ett annat skiftläge $fall ger ett enda fel", ({ genre }) => {
  const [yttre = ""] = genre.split("/");

  expect(felenMed(genre)).toEqual([expect.stringMatching(new RegExp(yttre, "i"))]);
});

test("samma yttre mapp i NFC och NFD godkänns, eftersom mappen skrivs i NFC", () => {
  const genrer = ["Övrigt/Polka".normalize("NFC"), "Övrigt/Vals".normalize("NFD")];

  expect(medGenrer({ genrer, regler: [] })).toMatchObject({ giltig: true });
});

test("en genre i NFD godkänns som yttre mapp för en genre i NFC", () => {
  const genrer = ["Övrigt".normalize("NFD"), "Övrigt/Polka".normalize("NFC")];

  expect(medGenrer({ genrer, regler: [] })).toMatchObject({ giltig: true });
});

test("en tom genrelista underkänns", () => {
  expect(medGenrer({ genrer: [], regler: [] })).toEqual(ettFelOm("genrer"));
});

/** Inställningarna med ändrade fält i en av grupperna `mappar`, `schema` och `zip`. */
const medGruppen = (grupp: "mappar" | "schema" | "zip", andrat: object) =>
  medInstallningar({ ...INSTALLNINGAR, [grupp]: { ...INSTALLNINGAR[grupp], ...andrat } });

const OKANT = { okant: 1 };

test.each([
  { fall: "genrer.json", kontrollera: () => medGenrer({ ...GENRER, ...OKANT }) },
  {
    fall: "en regel",
    kontrollera: () => medRegler({ tagg: "Nu Disco", genre: "Disco", ...OKANT }),
  },
  {
    fall: "installningar.json",
    kontrollera: () => medInstallningar({ ...INSTALLNINGAR, ...OKANT }),
  },
  { fall: "mappar", kontrollera: () => medGruppen("mappar", OKANT) },
  { fall: "schema", kontrollera: () => medGruppen("schema", OKANT) },
  { fall: "zip", kontrollera: () => medGruppen("zip", OKANT) },
])("ett okänt fält i $fall underkänns", ({ kontrollera }) => {
  expect(kontrollera()).toEqual(ettFelOm("okant"));
});

/** Objektet utan fältet, som när det saknas i filen. */
const utan = (objektet: object, falt: string): object =>
  Object.fromEntries(Object.entries(objektet).filter(([namn]) => namn !== falt));

test.each(Object.keys(INSTALLNINGAR))("en installningar.json utan fältet %s underkänns", (falt) => {
  expect(medInstallningar(utan(INSTALLNINGAR, falt))).toEqual(ettFelOm(falt));
});

test.each(["genrer", "regler"])("en genrer.json utan fältet %s underkänns", (falt) => {
  expect(medGenrer(utan(GENRER, falt))).toEqual(ettFelOm(falt));
});

test.each([
  { fall: "genrer.json är en lista", kontrollera: () => medGenrer([]) },
  { fall: "genrer.json är null", kontrollera: () => medGenrer(null) },
  {
    fall: "en genre inte är en text",
    kontrollera: () => medGenrer({ genrer: [1], regler: [] }),
  },
  { fall: "en regel inte är ett objekt", kontrollera: () => medRegler("Nu Disco") },
  { fall: "en regel saknar genren", kontrollera: () => medRegler({ tagg: "Nu Disco" }) },
  { fall: "installningar.json är en text", kontrollera: () => medInstallningar("schema") },
  {
    fall: "väntetiden inte är ett tal",
    kontrollera: () => medInstallningar({ ...INSTALLNINGAR, vantetidMinuter: "5" }),
  },
  {
    fall: "ljudändelserna inte är en lista",
    kontrollera: () => medInstallningar({ ...INSTALLNINGAR, ljudandelser: "mp3" }),
  },
  {
    fall: "ett mappnamn inte är en text",
    kontrollera: () => medGruppen("mappar", { sorterat: 1 }),
  },
])("konfigurationen underkänns när $fall", ({ kontrollera }) => {
  expect(kontrollera()).toMatchObject({ giltig: false });
});

test.each([
  { falt: "intervallMinuter", varde: 7 },
  { falt: "intervallMinuter", varde: 0 },
  { falt: "pausFran", varde: "03:30" },
  { falt: "pausTill", varde: "07:10" },
  { falt: "pausFran", varde: "24:00" },
  { falt: "pausTill", varde: "24:00" },
])("schemat med $falt $varde underkänns", ({ falt, varde }) => {
  expect(medGruppen("schema", { [falt]: varde })).toEqual(ettFelOm(falt));
});

test.each([5, 15, 60])("intervallet %i minuter delar 60 och godkänns", (intervallMinuter) => {
  expect(medGruppen("schema", { intervallMinuter })).toMatchObject({ giltig: true });
});

test.each(["09:00", "10:00", "19:00", "20:00", "23:00"])(
  "pausen får börja och sluta %s, som är en hel timme",
  (klockslaget) => {
    const svaret = medGruppen("schema", { pausFran: klockslaget, pausTill: klockslaget });

    expect(svaret).toMatchObject({ giltig: true });
  },
);

test("väntetiden 0 minuter godkänns, eftersom den inte är negativ", () => {
  const svaret = medInstallningar({ ...INSTALLNINGAR, vantetidMinuter: 0 });

  expect(svaret).toMatchObject({ giltig: true });
});
