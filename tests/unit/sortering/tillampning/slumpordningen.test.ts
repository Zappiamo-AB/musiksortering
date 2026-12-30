// Slumpordningen i en begränsad körning (T194, FR-022a och R15 punkt 11 i specs/002-sortering):
// efter MD5 av filens id, stigande.
import { expect, test } from "vitest";

import { iSlumpordning } from "../../../../src/sortering/tillampning/slumpordningen.ts";

/**
 * Id:na i facit, med början av MD5 som md5sum ger: a 0cc1, c 4a8a, abc 9001 och b 92eb. Det är varken
 * ordningen efter id eller den omvända.
 */
const FACIT = ["a", "c", "abc", "b"];

const filerna = (idn: readonly string[]) => idn.map((id) => ({ id }));

test.each([
  { fall: "efter id", listade: ["a", "abc", "b", "c"] },
  { fall: "efter id baklänges", listade: ["c", "b", "abc", "a"] },
  { fall: "i slumpordningen baklänges", listade: ["b", "abc", "c", "a"] },
  { fall: "i slumpordningen", listade: FACIT },
])("filerna ordnas efter MD5 av id:t, också när de är listade $fall", ({ listade }) => {
  expect(iSlumpordning(filerna(listade))).toEqual(filerna(FACIT));
});

test("listan som ordnas ändras inte, och filerna är desamma", () => {
  const forst = { id: "b", namn: "natt.mp3" };
  const sist = { id: "a", namn: "dag.mp3" };
  const listan = [forst, sist];

  const [nyForst, nySist] = iSlumpordning(listan);

  expect(listan).toEqual([forst, sist]);
  expect(nyForst).toBe(sist);
  expect(nySist).toBe(forst);
});
