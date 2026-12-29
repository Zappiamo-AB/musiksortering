// Sammanställningens fält i den här fasen: flyttade, manuell, vantar, kvar, utfall och fel (T088,
// FR-023, specs/002-sortering/contracts/revisionslogg.md, avsnittet Sammanställning).
import { expect, test } from "vitest";

import type { Beslut } from "../../../../src/sortering/doman/beslut.ts";
import { sammanstall } from "../../../../src/sortering/doman/sammanstallning.ts";
import { INTE_LJUD, OTOLKBAR } from "../../../../src/sortering/doman/skal.ts";
import { enFil, PLATSEN } from "../../../hjalp/sortering.ts";

const FLYTTA: Beslut = { typ: "flytta", plats: PLATSEN };
const VANTA: Beslut = { typ: "vanta" };

const avgjord = (id: string, beslut: Beslut) => ({ fil: enFil({ id, namn: `${id}.mp3` }), beslut });

test("flyttade och väntande filer räknas, och filerna till Manuell hantering listas i ordning", () => {
  const avgjorda = [
    avgjord("a", FLYTTA),
    avgjord("d", { typ: "manuell", skal: OTOLKBAR, namn: "d (2).mp3" }),
    avgjord("b", VANTA),
    avgjord("c", { typ: "manuell", skal: INTE_LJUD, namn: "c.mp3" }),
    avgjord("e", FLYTTA),
    avgjord("f", FLYTTA),
    avgjord("g", VANTA),
  ];

  expect(sammanstall({ avgjorda, kvar: 4, utfall: "klar" })).toStrictEqual({
    flyttade: 3,
    manuell: [
      { filId: "d", namn: "d.mp3", skal: { typ: "otolkbar", text: "går inte att tolka" } },
      { filId: "c", namn: "c.mp3", skal: { typ: "inte-ljud", text: "inte ett ljudformat" } },
    ],
    vantar: 2,
    kvar: 4,
    utfall: "klar",
  });
});

test("en avbruten körning har felet", () => {
  const fel = "Drive svarade inte";
  const avgjorda = [avgjord("a", FLYTTA)];

  expect(sammanstall({ avgjorda, kvar: 1, utfall: "avbruten", fel })).toStrictEqual({
    flyttade: 1,
    manuell: [],
    vantar: 0,
    kvar: 1,
    utfall: "avbruten",
    fel,
  });
});

test("en körning som avstod för att en annan pågick har utfallet upptagen", () => {
  expect(sammanstall({ avgjorda: [], kvar: 0, utfall: "upptagen" })).toStrictEqual({
    flyttade: 0,
    manuell: [],
    vantar: 0,
    kvar: 0,
    utfall: "upptagen",
  });
});
