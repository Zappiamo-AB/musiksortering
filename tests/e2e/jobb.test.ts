// Jobbet körs med kommandot i specs/002-sortering/contracts/jobbet.md och skriver driftposterna
// för start och slut i formatet i contracts/revisionslogg.md (T060).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import { driftpost, posterna } from "../hjalp/driftposter.ts";

const REPOT = fileURLToPath(new URL("../../", import.meta.url));

interface Fall {
  readonly namn: string;
  readonly argument: readonly string[];
  readonly miljon: NodeJS.ProcessEnv;
  readonly korning: string;
  readonly prov: boolean;
}

const FALLEN: readonly Fall[] = [
  { namn: "utan argument", argument: [], miljon: {}, korning: "lokal", prov: false },
  { namn: "med --prov", argument: ["--prov"], miljon: {}, korning: "lokal", prov: true },
  {
    namn: "i Cloud Run",
    argument: [],
    miljon: { CLOUD_RUN_EXECUTION: "sortering-abc12" },
    korning: "sortering-abc12",
    prov: false,
  },
];

/** Kör jobbet i en egen process, utan testkörningens miljövariabler. */
const korJobbet = ({ argument, miljon }: Pick<Fall, "argument" | "miljon">) =>
  spawnSync(process.execPath, ["src/ingangar/jobb.ts", ...argument], {
    cwd: REPOT,
    env: miljon,
    encoding: "utf8",
    timeout: 4_000,
  });

test.each(FALLEN)("jobbet skriver start och slut och avslutas med kod 0 $namn", (fallet) => {
  const svar = korJobbet(fallet);

  expect(svar.status, svar.stderr).toBe(0);
  expect(posterna(svar.stdout)).toEqual([
    driftpost(fallet, { handelse: "start" }),
    driftpost(fallet, { handelse: "slut", slutkod: 0 }),
  ]);
});

test("ett felskrivet --prov ger slutkod 1 och ingen post, så att det inte blir en vanlig körning", () => {
  const svar = korJobbet({ argument: ["--Prov"], miljon: {} });

  expect(svar.status, svar.stderr).toBe(1);
  expect(svar.stdout).toBe("");
});
