// Driftposterna i adaptern logg.ts, i formatet i specs/002-sortering/contracts/revisionslogg.md,
// avsnitten Gemensamma fält och Driftposter (T060).
import { expect, test } from "vitest";

import { skapaDriftlogg } from "../../../src/sortering/adaptrar/logg.ts";
import { driftpost, posterna } from "../../hjalp/driftposter.ts";

const STARTEN = "2027-01-10T08:00:00Z";
const SLUTET = "2027-01-10T08:00:01Z";

/** En driftlogg som skriver till en lista, med en klocka som testet ställer. */
const enDriftlogg = ({ korning = "lokal", prov = false } = {}) => {
  const skrivet: string[] = [];
  const klockan = { tid: STARTEN };
  const logg = skapaDriftlogg({
    korning,
    prov,
    nu: () => new Date(klockan.tid),
    skriv: (text) => {
      skrivet.push(text);
    },
  });
  return { logg, skrivet, klockan };
};

const tidpunkten = (post: unknown): number => Date.parse((post as { tid: string }).tid);

test("start och slut har de gemensamma fälten och sina egna, och inga andra fält", () => {
  const korningen = { korning: "sortering-abc12", prov: true };
  const { logg, skrivet } = enDriftlogg(korningen);

  logg.start();
  logg.slut(0);

  expect(posterna(skrivet.join(""))).toEqual([
    driftpost(korningen, { handelse: "start" }),
    driftpost(korningen, { handelse: "slut", slutkod: 0 }),
  ]);
});

test("slutposten bär slutkoden 1 när körningen slutade med ett fel", () => {
  const { logg, skrivet } = enDriftlogg();

  logg.slut(1);

  expect(posterna(skrivet.join(""))).toEqual([
    expect.objectContaining({ handelse: "slut", slutkod: 1 }),
  ]);
});

test("tid är när posten skrevs", () => {
  const { logg, skrivet, klockan } = enDriftlogg();

  logg.start();
  klockan.tid = SLUTET;
  logg.slut(0);

  expect(posterna(skrivet.join("")).map(tidpunkten)).toEqual([
    Date.parse(STARTEN),
    Date.parse(SLUTET),
  ]);
});

test("varje post skrivs för sig som en rad med radslut", () => {
  const { logg, skrivet } = enDriftlogg();

  logg.start();
  logg.slut(0);

  expect(skrivet).toEqual([
    expect.stringMatching(/^\{[^\n]*\}\n$/),
    expect.stringMatching(/^\{[^\n]*\}\n$/),
  ]);
});
