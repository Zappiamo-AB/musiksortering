// Nästa körning ur schemat i config/sortering/installningar.json (T074, R15 punkt 1, FR-002).
import { readFileSync } from "node:fs";

import { expect, test } from "vitest";

import { besluta } from "../../../../src/sortering/doman/beslut.ts";
import type { Installningar } from "../../../../src/sortering/doman/konfiguration.ts";
import { nastaKorning } from "../../../../src/sortering/doman/nastaKorning.ts";
import { skapaIndex } from "../../../../src/sortering/doman/platsindex.ts";
import { enFil, GENRER, taggarna } from "../../../hjalp/sortering.ts";

const FILEN = new URL("../../../../config/sortering/installningar.json", import.meta.url);

const lasInstallningar = (): Installningar =>
  JSON.parse(readFileSync(FILEN, "utf8")) as Installningar;

const nastaEfter = (tid: string): string =>
  nastaKorning(lasInstallningar().schema, new Date(tid)).toISOString();

/** Så många körningar i rad, från den första efter tiden. */
const korningarna = (efter: string, antal: number): string[] => {
  const starter = [nastaEfter(efter)];
  while (starter.length < antal) {
    starter.push(nastaEfter(starter.at(-1) ?? efter));
  }
  return starter;
};

const TIMMEN = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Stockholm",
  hour: "2-digit",
  hourCycle: "h23",
});

const timmen = (start: string): string => TIMMEN.format(new Date(start));

// scenario: 002 us1_s12
test("us1_s12: en fil som läggs klockan 03:30 sorteras av körningen 07:00, som är den första efter 03:30", () => {
  const lagd = new Date("2027-01-10T02:30:00Z");
  const start = nastaKorning(lasInstallningar().schema, lagd);

  const beslut = besluta({
    fil: enFil({ skapad: lagd, andrad: lagd }),
    undermappar: [],
    taggar: taggarna(),
    index: skapaIndex({ platser: [], manuell: [], dubbletter: [] }),
    konfiguration: { genrelista: GENRER, installningar: lasInstallningar() },
    nu: start,
  });

  expect(start.toISOString()).toBe("2027-01-10T06:00:00.000Z");
  expect(beslut).toMatchObject({ typ: "flytta" });
});

// Tiderna i Sverige: UTC+1 på vintern och UTC+2 på sommaren.
test.each([
  { fall: "08:03 är 08:10", efter: "2027-01-10T07:03:00Z", nasta: "2027-01-10T07:10:00.000Z" },
  { fall: "08:10 är 08:20", efter: "2027-01-10T07:10:00Z", nasta: "2027-01-10T07:20:00.000Z" },
  { fall: "23:55 är 00:00", efter: "2027-01-10T22:55:00Z", nasta: "2027-01-10T23:00:00.000Z" },
  { fall: "02:45 är 02:50", efter: "2027-01-10T01:45:00Z", nasta: "2027-01-10T01:50:00.000Z" },
  { fall: "02:50 är 07:00", efter: "2027-01-10T01:50:00Z", nasta: "2027-01-10T06:00:00.000Z" },
  { fall: "06:59 är 07:00", efter: "2027-01-10T05:59:00Z", nasta: "2027-01-10T06:00:00.000Z" },
  {
    fall: "03:30 på sommaren är 07:00",
    efter: "2027-07-10T01:30:00Z",
    nasta: "2027-07-10T05:00:00.000Z",
  },
])("nästa körning efter $fall svensk tid", ({ efter, nasta }) => {
  expect(nastaEfter(efter)).toBe(nasta);
});

// Sommartiden börjar 2027-03-28, då 02:00 blir 03:00, och slutar 2027-10-31, då 03:00 blir 02:00.
test.each([
  {
    fall: "01:50 när 02:00 blir 03:00 är 07:00 sommartid",
    efter: "2027-03-28T00:50:00Z",
    nasta: "2027-03-28T05:00:00.000Z",
  },
  {
    fall: "02:50 sommartid när 03:00 blir 02:00 är 02:00 normaltid",
    efter: "2027-10-31T00:50:00Z",
    nasta: "2027-10-31T01:00:00.000Z",
  },
  {
    fall: "02:50 normaltid när 03:00 har blivit 02:00 är 07:00 normaltid",
    efter: "2027-10-31T01:50:00Z",
    nasta: "2027-10-31T06:00:00.000Z",
  },
])("nästa körning efter $fall", ({ efter, nasta }) => {
  expect(nastaEfter(efter)).toBe(nasta);
});

test("ett dygn har 120 körningar och ingen mellan 03:00 och 07:00", () => {
  const starter = korningarna("2027-01-09T22:59:00Z", 121);

  expect(starter[0]).toBe("2027-01-09T23:00:00.000Z");
  expect(starter[120]).toBe("2027-01-10T23:00:00.000Z");
  expect(starter.filter((start) => /^0[3-6]/.test(timmen(start)))).toEqual([]);
});
