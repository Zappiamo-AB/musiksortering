// Spärren mot sortering utan --prov i en miljö där sorteringen inte är påslagen (T177, R15 punkt 10
// och specs/002-sortering/contracts/jobbet.md). Varje fall försöker göra det förbjudna genom
// ingången: en körning utan --prov, med den delade enheten angiven, och en Drive som registrerar
// om en klient skapas, för Drive eller Cloud Run. Bara värdet "pa" tillåter körningen (contracts/konfiguration.md).
import { expect, test } from "vitest";

import { driftpost } from "../../hjalp/driftposter.ts";
import { DriveIMinnet, ENHETEN } from "../../hjalp/driveIMinnet.ts";
import { korIngangen, MILJON } from "../../hjalp/jobbkorning.ts";

const UTAN_PROV = { korning: "sortering-abc12", prov: false };
const INGET_SKAPAT = { lasbara: [], flyttande: [], korningar: [] };

/** Kör jobbet med värdet i SORTERING, och med alla andra miljövariabler angivna. */
const korMed = (sortering: string | undefined, argument: readonly string[]) =>
  korIngangen({
    skapaDrive: () => new DriveIMinnet().medMapparna(),
    argument,
    miljo: { ...MILJON, SORTERING: sortering },
  });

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
    const { slutkod, skapat, posterna } = await korMed(sortering, []);

    expect({ slutkod, skapat, posterna }).toEqual({
      slutkod: 1,
      skapat: INGET_SKAPAT,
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
  const { slutkod, skapat } = await korMed("av", ["--prov"]);

  expect({ slutkod, skapat }).toEqual({
    slutkod: 0,
    skapat: { ...INGET_SKAPAT, lasbara: [ENHETEN] },
  });
});
