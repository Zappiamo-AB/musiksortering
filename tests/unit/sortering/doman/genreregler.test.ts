// Reglerna som översätter en genretagg till en genre i genrelistan, genom beslutet (T168, FR-003e,
// FR-013 och R17 punkt 6 i specs/002-sortering). Kontrollen av reglerna prövas i
// konfiguration.test.ts.
import { expect, test } from "vitest";

import { besluta } from "../../../../src/sortering/doman/beslut.ts";
import type { Mappningsregel } from "../../../../src/sortering/doman/konfiguration.ts";
import { skapaIndex } from "../../../../src/sortering/doman/platsindex.ts";
import { enFil, KONFIGURATION, NU, taggarna } from "../../../hjalp/sortering.ts";

const NU_DISCO: Mappningsregel = { tagg: "Nu Disco", genre: "Disco" };

/** Beslutet för en fil med genretaggen, när genrelistan har en undermapp och regeln. */
const beslutet = (genretagg: string, regel = NU_DISCO) =>
  besluta({
    fil: enFil(),
    undermappar: [],
    taggar: taggarna({ genrer: [genretagg] }),
    index: skapaIndex({ platser: [], manuell: [], dubbletter: [] }),
    konfiguration: {
      ...KONFIGURATION,
      genrelista: { genrer: ["House", "Disco", "Övrigt/Polka"], regler: [regel] },
    },
    nu: NU,
  });

const flyttasTill = (genre: string) => ({ typ: "flytta", plats: { genre: { namn: genre } } });

test.each(["Nu Disco", "nu disco", "NU DISCO", "  Nu Disco "])(
  "genretaggen '%s' ger genren i regeln för Nu Disco",
  (genretagg) => {
    expect(beslutet(genretagg)).toMatchObject(flyttasTill("Disco"));
  },
);

test("regelns tagg jämförs också utan skiftläge och yttre blanksteg", () => {
  const regel = { tagg: " nu DISCO ", genre: "Disco" };

  expect(beslutet("Nu Disco", regel)).toMatchObject(flyttasTill("Disco"));
});

test.each([
  { iRegeln: "NFC", iFilen: "NFD" },
  { iRegeln: "NFD", iFilen: "NFC" },
])("en regel i $iRegeln matchar en genretagg i $iFilen", ({ iRegeln, iFilen }) => {
  const tagg = "Småländsk Disco";
  const regel = { tagg: tagg.normalize(iRegeln), genre: "Disco" };

  expect(beslutet(tagg.normalize(iFilen), regel)).toMatchObject(flyttasTill("Disco"));
});

test("en regel kan ge en genre i en undermapp", () => {
  const regel = { tagg: "Hambo", genre: "Övrigt/Polka" };

  expect(beslutet("Hambo", regel)).toMatchObject(flyttasTill("Övrigt/Polka"));
});

test("den inre mappens namn matchar inte en genre i en undermapp utan en regel", () => {
  expect(beslutet("Polka")).toMatchObject({
    typ: "manuell",
    skal: { typ: "okand-genre", text: "okänd genre: Polka" },
  });
});

test("en genre i listan gäller som förut när det finns regler", () => {
  expect(beslutet("house ")).toMatchObject(flyttasTill("House"));
});

test.each(["Smygpolka", "nu disco HOUSE"])(
  "genretaggen '%s' utan regel står i skälet som i filen",
  (genretagg) => {
    expect(beslutet(genretagg)).toMatchObject({
      typ: "manuell",
      skal: { typ: "okand-genre", text: `okänd genre: ${genretagg}` },
    });
  },
);
