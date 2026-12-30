// Besluten i ordningen i specs/002-sortering/data-model.md, avsnittet Beslut (T071).
// `Dubblett` och övriga beslut om zip prövas i fas 3 och 4.
import { expect, test } from "vitest";

import { besluta } from "../../../../src/sortering/doman/beslut.ts";
import { skapaIndex } from "../../../../src/sortering/doman/platsindex.ts";
import { gallandeTaggar } from "../../../../src/sortering/doman/taggar.ts";
import { enFil, KONFIGURATION, NU, taggarna } from "../../../hjalp/sortering.ts";

const PLATSEN = "House/Ture Turbot/Ture Turbot - Natt i Linköping.mp3";
const TOMT = skapaIndex({ platser: [], manuell: [], dubbletter: [] });
const UPPTAGET = skapaIndex({
  platser: [{ nyckel: PLATSEN, filId: "fil-sorterad" }],
  manuell: [],
  dubbletter: [],
});

type Underlag = Parameters<typeof besluta>[0];

/** Beslutet för `natt.mp3` med fullständiga taggar, med det som testet ändrar. */
const beslutet = (andrat: Partial<Underlag> = {}) =>
  besluta({
    fil: enFil(),
    undermappar: [],
    taggar: taggarna(),
    index: TOMT,
    konfiguration: KONFIGURATION,
    nu: NU,
    ...andrat,
  });

const manuell = (typ: string, text: string, namn = "natt.mp3") => ({
  typ: "manuell",
  skal: { typ, text },
  namn,
});

const LANGE_SEDAN = new Date("2014-06-01T12:00:00Z");
const TVA_MINUTER_SEDAN = new Date("2027-01-10T07:58:00Z");
const NASTAN_FEM_MINUTER_SEDAN = new Date("2027-01-10T07:55:00.001Z");
const FEM_MINUTER_SEDAN = new Date("2027-01-10T07:55:00Z");

/** Ett Google-dokument, som saknar MD5 i Drive. */
const ettDokument = (namn: string, skapad = LANGE_SEDAN) =>
  enFil({ namn, skapad, mimeTyp: "application/vnd.google-apps.document", md5: null });

test("en fil med fullständiga taggar och en genre i listan flyttas till sin plats", () => {
  expect(beslutet()).toEqual({
    typ: "flytta",
    plats: {
      genre: { namn: "House" },
      artistmapp: "Ture Turbot",
      filnamn: { namn: "Ture Turbot - Natt i Linköping.mp3", andelse: "mp3" },
    },
  });
});

test("en genretagg med gemener och avslutande blanksteg ger genren i listan", () => {
  expect(beslutet({ taggar: taggarna({ genrer: ["house "] }) })).toMatchObject({
    typ: "flytta",
    plats: { genre: { namn: "House" } },
  });
});

test("ändelsen skrivs med gemener på platsen", () => {
  expect(beslutet({ fil: enFil({ namn: "NATT.MP3" }) })).toMatchObject({
    typ: "flytta",
    plats: { filnamn: { namn: "Ture Turbot - Natt i Linköping.mp3" } },
  });
});

test.each([
  { fall: "ändrades för 2 minuter sedan", skapad: LANGE_SEDAN, andrad: TVA_MINUTER_SEDAN },
  { fall: "skapades för 2 minuter sedan", skapad: TVA_MINUTER_SEDAN, andrad: LANGE_SEDAN },
  {
    fall: "ändrades för knappt 5 minuter sedan",
    skapad: LANGE_SEDAN,
    andrad: NASTAN_FEM_MINUTER_SEDAN,
  },
])("en fil som $fall väntar", ({ skapad, andrad }) => {
  expect(beslutet({ fil: enFil({ skapad, andrad }) })).toEqual({ typ: "vanta" });
});

test("en fil som har legat orörd i 5 minuter väntar inte längre", () => {
  const fil = enFil({ skapad: FEM_MINUTER_SEDAN, andrad: FEM_MINUTER_SEDAN });

  expect(beslutet({ fil })).toMatchObject({ typ: "flytta" });
});

// En tid längre fram än väntetiden kommer från en dator med fel klocka (R15 punkt 8).
const AR_2031 = new Date("2031-01-10T08:00:00Z");
const OM_FEM_MINUTER = new Date("2027-01-10T08:05:00Z");
const OM_DRYGT_FEM_MINUTER = new Date("2027-01-10T08:05:00.001Z");

test.each([
  { fall: "ändrades 2031", skapad: LANGE_SEDAN, andrad: AR_2031 },
  { fall: "skapades 2031", skapad: AR_2031, andrad: LANGE_SEDAN },
  { fall: "skapades och ändrades 2031", skapad: AR_2031, andrad: AR_2031 },
  { fall: "ändrades om drygt 5 minuter", skapad: LANGE_SEDAN, andrad: OM_DRYGT_FEM_MINUTER },
  { fall: "skapades om drygt 5 minuter", skapad: OM_DRYGT_FEM_MINUTER, andrad: LANGE_SEDAN },
])("en fil som enligt Drive $fall sorteras", ({ skapad, andrad }) => {
  expect(beslutet({ fil: enFil({ skapad, andrad }) })).toMatchObject({ typ: "flytta" });
});

test.each([
  { fall: "ändrades 2031 men skapades nyss", skapad: TVA_MINUTER_SEDAN, andrad: AR_2031 },
  { fall: "skapades 2031 men ändrades nyss", skapad: AR_2031, andrad: TVA_MINUTER_SEDAN },
  { fall: "ändrades om 5 minuter", skapad: LANGE_SEDAN, andrad: OM_FEM_MINUTER },
  { fall: "skapades om 5 minuter", skapad: OM_FEM_MINUTER, andrad: LANGE_SEDAN },
])("en fil som enligt Drive $fall väntar", ({ skapad, andrad }) => {
  expect(beslutet({ fil: enFil({ skapad, andrad }) })).toEqual({ typ: "vanta" });
});

test("väntetiden kommer ur konfigurationen", () => {
  const installningar = { ...KONFIGURATION.installningar, vantetidMinuter: 1 };
  const fil = enFil({ andrad: TVA_MINUTER_SEDAN });

  expect(beslutet({ fil, konfiguration: { ...KONFIGURATION, installningar } })).toMatchObject({
    typ: "flytta",
  });
});

test.each(["paket.zip", "PAKET.ZIP"])(
  "zip-filen %s väntar tills fas 4, oavsett tiderna",
  (namn) => {
    const fil = enFil({ namn, mimeTyp: "application/zip" });

    expect(beslutet({ fil, taggar: null })).toEqual({ typ: "vanta" });
  },
);

test.each([
  { fall: "en bild", fil: enFil({ namn: "omslag.jpg", mimeTyp: "image/jpeg" }) },
  { fall: "en fil utan ändelse", fil: enFil({ namn: "omslag" }) },
  { fall: "ett Google-dokument med namnet x.mp3", fil: ettDokument("x.mp3") },
  { fall: "ett Google-dokument med namnet x.zip", fil: ettDokument("x.zip") },
])("$fall är inte ett ljudformat", ({ fil }) => {
  expect(beslutet({ fil, taggar: null })).toEqual(
    manuell("inte-ljud", "inte ett ljudformat", fil.namn),
  );
});

test("ett Google-dokument som är nyare än väntetiden väntar", () => {
  const fil = ettDokument("x.mp3", TVA_MINUTER_SEDAN);

  expect(beslutet({ fil, taggar: null })).toEqual({ typ: "vanta" });
});

test("en fil vars taggar inte gick att läsa går inte att tolka", () => {
  expect(beslutet({ taggar: null })).toEqual(manuell("otolkbar", "går inte att tolka"));
});

const INGA_TAGGAR = { genrer: [], artister: [], titel: null };

test.each([
  { fall: "genren", taggar: taggarna({ genrer: [] }), text: "genre saknades" },
  { fall: "artisten", taggar: taggarna({ artister: [] }), text: "artist saknades" },
  { fall: "titeln", taggar: taggarna({ titel: null }), text: "titel saknades" },
  { fall: "alla tre", taggar: INGA_TAGGAR, text: "genre saknades" },
  {
    fall: "artisten och titeln",
    taggar: { ...INGA_TAGGAR, genrer: ["House"] },
    text: "artist saknades",
  },
])("skälet är '$text' när $fall saknas", ({ taggar, text }) => {
  expect(beslutet({ taggar })).toEqual(manuell("saknas", text));
});

test("en artist som ger en tom artistmapp räknas som saknad", () => {
  const taggar = taggarna({ artister: [" feat. Stig Spigg"] });

  expect(beslutet({ taggar })).toEqual(manuell("saknas", "artist saknades"));
});

test("titeln räknas som saknad när filnamnet inte ryms ens utan den", () => {
  const taggar = taggarna({ artister: ["a".repeat(300)] });

  expect(beslutet({ taggar })).toEqual(manuell("saknas", "titel saknades"));
});

/** Beslutet för en fil med artistvärdena, så som de står i filens egen tagg. */
const beslutetMedArtisterna = (...artister: readonly string[]) =>
  beslutet({ taggar: gallandeTaggar("mp3", { id3v2: taggarna({ artister, titel: "Natt" }) }) });

test.each([
  {
    fall: "tre värden",
    artister: ["Ture Turbot", "Stig Spigg", "Gun Gädda"],
    artistmapp: "Ture Turbot",
    namn: "Ture Turbot, Stig Spigg, Gun Gädda - Natt.mp3",
  },
  {
    fall: "ett tomt värde först",
    artister: [" ", "Stig Spigg", "Ture Turbot"],
    artistmapp: "Stig Spigg",
    namn: "Stig Spigg, Ture Turbot - Natt.mp3",
  },
  {
    fall: "ett upprepat värde",
    artister: ["Ture Turbot", "Stig Spigg", "Ture Turbot"],
    artistmapp: "Ture Turbot",
    namn: "Ture Turbot, Stig Spigg - Natt.mp3",
  },
])("alla artister ger filnamnet och den första mappen: $fall", (fallet) => {
  const { artister, artistmapp, namn } = fallet;

  expect(beslutetMedArtisterna(...artister)).toMatchObject({
    typ: "flytta",
    plats: { artistmapp, filnamn: { namn } },
  });
});

test("artisten saknas när alla artistvärden är tomma", () => {
  expect(beslutetMedArtisterna("", "  ")).toEqual(manuell("saknas", "artist saknades"));
});

test("artisterna utelämnas ur filnamnet när de är så många att sökvägen blir för lång", () => {
  const artister = Array.from({ length: 30 }, (_, nummer) => `Artist ${nummer.toString()}`);

  expect(beslutetMedArtisterna(...artister)).toMatchObject({
    typ: "flytta",
    plats: { artistmapp: "Artist 0", filnamn: { namn: "Natt.mp3" } },
  });
});

// Sökvägen är högst 140 tecken från och med Sorterat/ (FR-008b).
test("titeln räknas som saknad när artistmappen fyller sökvägen", () => {
  const taggar = taggarna({ artister: ["a".repeat(120)] });

  expect(beslutet({ taggar })).toEqual(manuell("saknas", "titel saknades"));
});

test.each([
  {
    fall: "titlarna är lika fram till kortningen",
    taggar: { titel: `${"a".repeat(109)} dag` },
    nyckel: `House/Ture Turbot/${"a".repeat(109)}.mp3`,
  },
  {
    fall: "bara de utelämnade artisterna skiljer",
    taggar: { artister: ["Ture Turbot", "Stig Spigg"], titel: "a".repeat(100) },
    nyckel: `House/Ture Turbot/${"a".repeat(100)}.mp3`,
  },
])("två låtar med för långa sökvägar krockar när $fall", ({ taggar, nyckel }) => {
  const index = skapaIndex({
    platser: [{ nyckel, filId: "fil-sorterad" }],
    manuell: [],
    dubbletter: [],
  });

  expect(beslutet({ index, taggar: taggarna(taggar) })).toEqual(
    manuell("krock", `krock med ${nyckel}`),
  );
});

test("en genre utanför listan ger skälet med genretaggen", () => {
  expect(beslutet({ taggar: taggarna({ genrer: ["Polka"] }) })).toEqual(
    manuell("okand-genre", "okänd genre: Polka"),
  );
});

test("en upptagen plats ger en krock med platsen", () => {
  expect(beslutet({ index: UPPTAGET })).toEqual(manuell("krock", `krock med ${PLATSEN}`));
});

test("filen får ett löpnummer när namnet finns i Manuell hantering", () => {
  const index = skapaIndex({ platser: [], manuell: ["natt.mp3"], dubbletter: [] });

  expect(beslutet({ index, taggar: null })).toEqual(
    manuell("otolkbar", "går inte att tolka", "natt (2).mp3"),
  );
});

// Samma text kan vara kodad på två sätt i Unicode. Platserna och namnen jämförs i NFC (R17 punkt 7).
const KODNINGARNA = [
  { iMappen: "NFC", iFilen: "NFD" },
  { iMappen: "NFD", iFilen: "NFC" },
  { iMappen: "NFD", iFilen: "NFD" },
];

test("genren, artistmappen och filnamnet skrivs i NFC", () => {
  const genren = "Småländsk Pop";
  const genrelista = { genrer: [genren.normalize("NFD")], regler: [] };
  const taggar = {
    genrer: [genren.normalize("NFD")],
    artister: ["Björn".normalize("NFD")],
    titel: "Kväll".normalize("NFD"),
  };

  expect(beslutet({ taggar, konfiguration: { ...KONFIGURATION, genrelista } })).toEqual({
    typ: "flytta",
    plats: {
      genre: { namn: genren.normalize("NFC") },
      artistmapp: "Björn".normalize("NFC"),
      filnamn: { namn: "Björn - Kväll.mp3".normalize("NFC"), andelse: "mp3" },
    },
  });
});

test.each(KODNINGARNA)(
  "en plats i $iMappen i Sorterat ger en krock med taggar i $iFilen",
  ({ iMappen, iFilen }) => {
    const nyckel = "House/Björn/Björn - Kväll.mp3".normalize(iMappen);
    const index = skapaIndex({
      platser: [{ nyckel, filId: "fil-sorterad" }],
      manuell: [],
      dubbletter: [],
    });
    const taggar = taggarna({
      artister: ["Björn".normalize(iFilen)],
      titel: "Kväll".normalize(iFilen),
    });

    expect(beslutet({ index, taggar })).toEqual(
      manuell("krock", "krock med House/Björn/Björn - Kväll.mp3".normalize("NFC")),
    );
  },
);

test.each(KODNINGARNA)(
  "namnet i $iMappen i Manuell hantering är upptaget för en fil i $iFilen, som behåller sin kodning",
  ({ iMappen, iFilen }) => {
    const index = skapaIndex({
      platser: [],
      manuell: ["kväll.mp3".normalize(iMappen)],
      dubbletter: [],
    });
    const fil = enFil({ namn: "kväll.mp3".normalize(iFilen) });

    expect(beslutet({ fil, index, taggar: null })).toMatchObject({
      typ: "manuell",
      namn: "kväll (2).mp3".normalize(iFilen),
    });
  },
);

test("en fil till Manuell hantering behåller sitt namn i NFD", () => {
  const namn = "kväll.mp3".normalize("NFD");

  expect(beslutet({ fil: enFil({ namn }), taggar: null })).toMatchObject({ namn });
});

// Varje fil uppfyller villkoret för sitt beslut och för ett senare. Det tidigare gäller.
test.each<{ fall: string; andrat: Partial<Underlag>; beslut: object }>([
  {
    fall: "väntetiden före inte ett ljudformat",
    andrat: { fil: enFil({ skapad: TVA_MINUTER_SEDAN, namn: "omslag.jpg" }), taggar: null },
    beslut: { typ: "vanta" },
  },
  {
    fall: "saknade taggar före okänd genre",
    andrat: { taggar: taggarna({ genrer: ["Polka"], titel: null }) },
    beslut: { skal: { typ: "saknas" } },
  },
])("ordningen är $fall", ({ andrat, beslut }) => {
  expect(beslutet(andrat)).toMatchObject(beslut);
});
