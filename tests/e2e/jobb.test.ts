// Jobbet i en egen process, med kommandot i specs/002-sortering/contracts/jobbet.md: slutkoderna
// och driftposterna när det stannar innan körningen har börjat (T078 och T194). Spärrens alla värden prövas i
// tests/e2e/sortering/sparren.test.ts, miljövariablerna i miljon.test.ts och körningarna i de andra
// testerna där.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import { driftpost, posterna } from "../hjalp/driftposter.ts";

const REPOT = fileURLToPath(new URL("../../", import.meta.url));

interface Fall {
  readonly argument: readonly string[];
  readonly miljon: NodeJS.ProcessEnv;
}

/** Kör jobbet i en egen process, utan testkörningens miljövariabler. */
const korJobbet = ({ argument, miljon }: Fall) =>
  spawnSync(process.execPath, ["src/ingangar/jobb.ts", ...argument], {
    cwd: REPOT,
    env: miljon,
    encoding: "utf8",
    timeout: 4_000,
  });

// Larmet räknar misslyckade körningar, så processen själv måste avslutas med kod 1.
test("utan --prov och utan SORTERING avslutas processen med kod 1", () => {
  const svar = korJobbet({ argument: [], miljon: {} });

  expect(svar.status, svar.stderr).toBe(1);
  expect(posterna(svar.stdout).at(-1)).toEqual(
    driftpost({ korning: "lokal", prov: false }, { handelse: "slut", slutkod: 1 }),
  );
});

// Körningen är tillåten, så att det är argumentet och inte spärren som stoppar den.
test("ett felskrivet --prov ger slutkod 1 och ingen post, så att det inte blir en vanlig körning", () => {
  const svar = korJobbet({ argument: ["--Prov"], miljon: { SORTERING: "pa" } });

  expect(svar.status, svar.stderr).toBe(1);
  expect(svar.stdout).toBe("");
});

// Ett ogiltigt antal i --hogst (FR-022a, contracts/jobbet.md, Slutkoder), i ett läge där ett giltigt
// antal är tillåtet. Ett antal som godtas av misstag syns som posten start. Jobbet når ändå
// aldrig Drive, eftersom DELAD_ENHET saknas.
test.each([
  { fall: "0", hogst: "--hogst=0" },
  { fall: "101", hogst: "--hogst=101" },
  { fall: "negativt", hogst: "--hogst=-1" },
  { fall: "ett decimaltal", hogst: "--hogst=2.5" },
  { fall: "text", hogst: "--hogst=tjugo" },
  { fall: "ett tal följt av text", hogst: "--hogst=20st" },
  { fall: "tomt", hogst: "--hogst=" },
  { fall: "utan värde", hogst: "--hogst" },
])("--hogst som är $fall ger slutkod 1 och ingen post", ({ hogst }) => {
  const korningen = korJobbet({ argument: [hogst], miljon: { SORTERING: "begransad" } });
  const provkorningen = korJobbet({ argument: ["--prov", hogst], miljon: {} });

  expect([korningen.status, provkorningen.status]).toEqual([1, 1]);
  expect([korningen.stdout, provkorningen.stdout]).toEqual(["", ""]);
});

// Provet når aldrig Drive eller Cloud Run, eftersom jobbet inte vet vilken enhet det gäller. CI kör
// containern på samma sätt (R22 punkt 4), så felet ska säga vilken variabel som saknas.
test.each([
  { fall: "--prov", argument: ["--prov"], miljon: {}, prov: true },
  { fall: "en vanlig körning", argument: [], miljon: { SORTERING: "pa" }, prov: false },
  {
    fall: "en begränsad körning",
    argument: ["--hogst=20"],
    miljon: { SORTERING: "begransad" },
    prov: false,
  },
])("$fall utan DELAD_ENHET avslutas som ett fel med slutkod 1", ({ argument, miljon, prov }) => {
  const korningen = { korning: "lokal", prov };

  const svar = korJobbet({ argument, miljon });

  expect(svar.status, svar.stderr).toBe(1);
  expect(posterna(svar.stdout)).toEqual([
    driftpost(korningen, { handelse: "start" }),
    driftpost(korningen, {
      severity: "ERROR",
      handelse: "fel",
      fel: expect.stringContaining("DELAD_ENHET") as unknown,
    }),
    driftpost(korningen, { handelse: "slut", slutkod: 1 }),
  ]);
});
