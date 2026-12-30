// Spärren mot sortering utan --prov i en miljö där sorteringen inte är påslagen (T177, R15 punkt 10
// och specs/002-sortering/contracts/jobbet.md). Varje fall försöker göra det förbjudna genom
// ingången: en körning utan --prov, med den delade enheten angiven, och en Drive som registrerar
// om en klient skapas. Bara värdet "pa" tillåter körningen (contracts/konfiguration.md).
import { expect, test } from "vitest";

import { korJobbet } from "../../../src/ingangar/jobb.ts";
import { driftpost, posterna } from "../../hjalp/driftposter.ts";
import { DriveIMinnet, ENHETEN } from "../../hjalp/driveIMinnet.ts";
import { NU } from "../../hjalp/sortering.ts";

const KORNINGEN = "sortering-abc12";
const UTAN_PROV = { korning: KORNINGEN, prov: false };

/** Kör jobbet och svarar med slutkoden, posterna och enheterna som en klient skapades för. */
const korMed = async (sortering: string | undefined, argument: readonly string[]) => {
  const skrivet: string[] = [];
  const klienter: string[] = [];
  const slutkod = await korJobbet({
    argument,
    miljo: { DELAD_ENHET: ENHETEN, CLOUD_RUN_EXECUTION: KORNINGEN, SORTERING: sortering },
    klocka: { nu: () => NU },
    skriv: (text) => {
      skrivet.push(text);
    },
    skapaDrive: (enhet) => {
      klienter.push(enhet);
      return new DriveIMinnet().medMapparna();
    },
  });
  return { slutkod, klienter, posterna: posterna(skrivet.join("")) };
};

test.each([
  { namn: "saknas", sortering: undefined },
  { namn: "är tom", sortering: "" },
  { namn: "är av", sortering: "av" },
  { namn: "är PA med versaler", sortering: "PA" },
  { namn: "är Pa med stor bokstav", sortering: "Pa" },
  { namn: "är på med å", sortering: "på" },
  { namn: "är pa med mellanslag före", sortering: " pa" },
  { namn: "är pa med mellanslag efter", sortering: "pa " },
  { namn: "är pa med radbrytning efter", sortering: "pa\n" },
  { namn: "börjar med pa", sortering: "paus" },
  { namn: "är true", sortering: "true" },
  { namn: "är 1", sortering: "1" },
])(
  "utan --prov stannar jobbet med kod 1 utan klient för Drive när SORTERING $namn",
  async ({ sortering }) => {
    const korningen = await korMed(sortering, []);

    expect(korningen).toEqual({
      slutkod: 1,
      klienter: [],
      posterna: [
        driftpost(UTAN_PROV, { handelse: "start" }),
        driftpost(UTAN_PROV, {
          severity: "ERROR",
          handelse: "fel",
          fel: expect.stringMatching(/\S/) as unknown,
        }),
        driftpost(UTAN_PROV, { handelse: "slut", slutkod: 1 }),
      ],
    });
  },
);

test("spärren påverkar inte en provkörning när SORTERING är av", async () => {
  const { slutkod, klienter } = await korMed("av", ["--prov"]);

  expect({ slutkod, klienter }).toEqual({ slutkod: 0, klienter: [ENHETEN] });
});
