// Väntan före ett omförsök slutar när läsningen avbryts, så att en timer inte håller jobbet igång
// (T171, R15 punkt 3 i specs/002-sortering).
import { expect, test } from "vitest";

import { vanta } from "../../../src/sortering/adaptrar/klocka.ts";

const EN_MINUT_MS = 60_000;

test("väntan slutar när tiden har gått", async () => {
  const start = performance.now();

  await vanta(20);

  // Timern avrundar till hela millisekunder.
  expect(performance.now() - start).toBeGreaterThanOrEqual(19);
});

test("en väntan som avbryts slutar direkt", async () => {
  const avbrytaren = new AbortController();
  const vantan = Promise.allSettled([vanta(EN_MINUT_MS, avbrytaren.signal)]);

  avbrytaren.abort();

  expect(await vantan).toHaveLength(1);
}, 1_000);
