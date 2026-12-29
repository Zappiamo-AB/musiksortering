// Sammanställningens fält i den här fasen: flyttade, vantar, kvar, utfall och fel (T088,
// specs/002-sortering/contracts/revisionslogg.md, avsnittet Sammanställning).
import { expect, test } from "vitest";

import type { Beslut } from "../../../../src/sortering/doman/beslut.ts";
import { sammanstall } from "../../../../src/sortering/doman/sammanstallning.ts";
import { OTOLKBAR } from "../../../../src/sortering/doman/skal.ts";
import { PLATSEN } from "../../../hjalp/sortering.ts";

const FLYTTA: Beslut = { typ: "flytta", plats: PLATSEN };
const MANUELL: Beslut = { typ: "manuell", skal: OTOLKBAR, namn: "natt.mp3" };
const VANTA: Beslut = { typ: "vanta" };

test("flyttade och väntande filer räknas var för sig, utan filerna till Manuell hantering", () => {
  const beslut = [FLYTTA, VANTA, MANUELL, FLYTTA, FLYTTA, VANTA];

  expect(sammanstall({ beslut, kvar: 4, utfall: "klar" })).toStrictEqual({
    flyttade: 3,
    vantar: 2,
    kvar: 4,
    utfall: "klar",
  });
});

test("en avbruten körning har felet", () => {
  const fel = "Drive svarade inte";

  expect(sammanstall({ beslut: [FLYTTA], kvar: 1, utfall: "avbruten", fel })).toStrictEqual({
    flyttade: 1,
    vantar: 0,
    kvar: 1,
    utfall: "avbruten",
    fel,
  });
});

test("en körning som avstod för att en annan pågick har utfallet upptagen", () => {
  expect(sammanstall({ beslut: [], kvar: 0, utfall: "upptagen" })).toStrictEqual({
    flyttade: 0,
    vantar: 0,
    kvar: 0,
    utfall: "upptagen",
  });
});
