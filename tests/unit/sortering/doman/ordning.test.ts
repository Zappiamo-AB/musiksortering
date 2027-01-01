// Ordningen för filerna i Osorterat, med indexet uppdaterat efter varje beslut (T072, R15 punkt 5).
import { expect, test } from "vitest";

import { besluta, type Beslut } from "../../../../src/sortering/doman/beslut.ts";
import type { Musikfil } from "../../../../src/sortering/doman/musikfil.ts";
import { iOrdning } from "../../../../src/sortering/doman/ordning.ts";
import { skapaIndex, uppdateraIndex } from "../../../../src/sortering/doman/platsindex.ts";
import { enFil, KONFIGURATION, NU, taggarna } from "../../../hjalp/sortering.ts";

const TIDIGT = new Date("2027-01-09T08:00:00Z");
const SENARE = new Date("2027-01-09T09:00:00Z");

const TIDIG_B = enFil({ id: "b", md5: "md5-b", skapad: TIDIGT });
const TIDIG_C = enFil({ id: "c", md5: "md5-c", skapad: TIDIGT });
const SEN_A = enFil({ id: "a", md5: "md5-a", skapad: SENARE });

const idn = (filer: readonly Musikfil[]): string[] => filer.map((fil) => fil.id);

/** Besluten i ordning, där varje beslut ser indexet efter det förra. */
const beslutenFor = (filer: readonly Musikfil[]): (readonly [string, Beslut["typ"]])[] => {
  let index = skapaIndex({ platser: [], manuell: [], dubbletter: [] });
  return iOrdning(filer).map((fil) => {
    const beslut = besluta({
      fil,
      undermappar: [],
      taggar: taggarna(),
      index,
      konfiguration: KONFIGURATION,
      nu: NU,
    });
    index = uppdateraIndex(index, fil, beslut);
    return [fil.id, beslut.typ];
  });
};

test("filerna ordnas efter när de skapades och sedan efter id, båda stigande", () => {
  expect(idn(iOrdning([SEN_A, TIDIG_C, TIDIG_B]))).toEqual(["b", "c", "a"]);
  expect(idn(iOrdning([TIDIG_B, TIDIG_C, SEN_A]))).toEqual(["b", "c", "a"]);
});

test("ordningen beror inte på när filerna ändrades", () => {
  const andradSist = { ...TIDIG_B, andrad: SENARE };

  expect(idn(iOrdning([SEN_A, andradSist]))).toEqual(["b", "a"]);
});

test("listan som ordnas ändras inte", () => {
  const filer = [SEN_A, TIDIG_B];

  iOrdning(filer);

  expect(idn(filer)).toEqual(["a", "b"]);
});

test.each([
  { fall: "listade med den senare först", filer: [SEN_A, TIDIG_B] },
  { fall: "listade med den tidigare först", filer: [TIDIG_B, SEN_A] },
])("av två filer med samma taggar får den som skapades först platsen, $fall", ({ filer }) => {
  expect(beslutenFor(filer)).toEqual([
    ["b", "flytta"],
    ["a", "manuell"],
  ]);
});
