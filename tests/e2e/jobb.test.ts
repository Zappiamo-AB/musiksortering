// Jobbet körs med kommandot i specs/002-sortering/contracts/jobbet.md och skriver driftposterna
// för start och slut i formatet i contracts/revisionslogg.md (T060). Utan --prov skriver jobbet
// bara dem, och bara när SORTERING är pa (T177). Spärrens alla värden prövas i
// tests/e2e/sortering/sparren.test.ts och provkörningens utfall i provkorning.test.ts där.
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
  {
    namn: "utan argument",
    argument: [],
    miljon: { SORTERING: "pa" },
    korning: "lokal",
    prov: false,
  },
  {
    namn: "i Cloud Run",
    argument: [],
    miljon: { SORTERING: "pa", CLOUD_RUN_EXECUTION: "sortering-abc12" },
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

// Provet når aldrig Drive, eftersom jobbet inte vet vilken enhet det gäller.
test("--prov utan DELAD_ENHET avslutas som ett fel med slutkod 1", () => {
  const korningen = { korning: "lokal", prov: true };

  const svar = korJobbet({ argument: ["--prov"], miljon: {} });

  expect(svar.status, svar.stderr).toBe(1);
  const skrivna = posterna(svar.stdout);
  expect(skrivna[0]).toEqual(driftpost(korningen, { handelse: "start" }));
  expect(skrivna).toContainEqual(
    driftpost(korningen, {
      severity: "ERROR",
      handelse: "fel",
      fel: expect.stringMatching(/\S/) as unknown,
    }),
  );
  expect(skrivna).not.toContainEqual(expect.objectContaining({ logg: "sammanstallning" }));
  expect(skrivna.at(-1)).toEqual(driftpost(korningen, { handelse: "slut", slutkod: 1 }));
});
