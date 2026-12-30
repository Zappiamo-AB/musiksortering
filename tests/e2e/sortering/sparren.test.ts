// Spärren mot sortering utan --prov i en miljö där sorteringen inte är påslagen (T177 och T194,
// R15 punkt 10 och 11 och specs/002-sortering/contracts/jobbet.md). Varje fall går genom ingången,
// med den delade enheten angiven, och registrerar om en klient skapas, för Drive eller Cloud Run.
// Värdet "pa" tillåter en körning utan --prov, och "begransad" bara med --hogst
// (contracts/konfiguration.md).
import { expect, test } from "vitest";

import { driftpost } from "../../hjalp/driftposter.ts";
import { DriveIMinnet, ENHETEN } from "../../hjalp/driveIMinnet.ts";
import { JOBBET } from "../../hjalp/falskCloudRun.ts";
import { korIngangen, MILJON } from "../../hjalp/jobbkorning.ts";

const UTAN_PROV = { korning: "sortering-abc12", prov: false };
const HOGST = "--hogst=2";
const INGET_SKAPAT = { lasbara: [], flyttande: [], korningar: [] };

/** Kör jobbet med värdet i SORTERING, och med alla andra miljövariabler angivna. */
const korMed = (sortering: string | undefined, argument: readonly string[]) =>
  korIngangen({
    skapaDrive: () => new DriveIMinnet().medMapparna(),
    argument,
    miljo: { ...MILJON, SORTERING: sortering },
  });

/** Värdena som inte tillåter någon körning utan --prov. */
const AVSTANGDA: readonly { readonly namn: string; readonly sortering: string | undefined }[] = [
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
];

/** En körning som spärren stoppade, med en felpost som matchar uttrycket. */
const stoppad = (felet: RegExp) => ({
  slutkod: 1,
  skapat: INGET_SKAPAT,
  posterna: [
    driftpost(UTAN_PROV, { handelse: "start" }),
    driftpost(UTAN_PROV, {
      severity: "ERROR",
      handelse: "fel",
      fel: expect.stringMatching(felet) as unknown,
    }),
    driftpost(UTAN_PROV, { handelse: "slut", slutkod: 1 }),
  ],
});

test.each(AVSTANGDA)(
  "utan --prov stannar jobbet med kod 1 utan klient för Drive när SORTERING $namn",
  async ({ sortering }) => {
    const { slutkod, skapat, posterna } = await korMed(sortering, []);

    expect({ slutkod, skapat, posterna }).toEqual(stoppad(/SORTERING/));
  },
);

test.each([
  ...AVSTANGDA,
  { namn: "är Begransad med stor bokstav", sortering: "Begransad" },
  { namn: "är begränsad med ä", sortering: "begränsad" },
  { namn: "är begransad med mellanslag efter", sortering: "begransad " },
])("--hogst släpper inte fram körningen när SORTERING $namn", async ({ sortering }) => {
  const { slutkod, skapat, posterna } = await korMed(sortering, [HOGST]);

  expect({ slutkod, skapat, posterna }).toEqual(stoppad(/SORTERING/));
});

test("i läget begransad stoppas en körning utan argument, och felet säger att --hogst krävs", async () => {
  const { slutkod, skapat, posterna } = await korMed("begransad", []);

  expect({ slutkod, skapat, posterna }).toEqual(stoppad(/^(?=.*SORTERING)(?=.*--hogst)/));
});

test.each([
  { sortering: "pa", argument: [] },
  { sortering: "pa", argument: [HOGST] },
  { sortering: "begransad", argument: [HOGST] },
])("SORTERING=$sortering tillåter en körning med argumenten $argument", async (fallet) => {
  const { slutkod, skapat } = await korMed(fallet.sortering, fallet.argument);

  expect({ slutkod, skapat }).toEqual({
    slutkod: 0,
    skapat: { lasbara: [], flyttande: [ENHETEN], korningar: [JOBBET] },
  });
});

test.each(
  ["pa", "begransad", "av", undefined].flatMap((sortering) => [
    { sortering, argument: ["--prov"] },
    { sortering, argument: ["--prov", HOGST] },
  ]),
)("spärren påverkar inte $argument när SORTERING är $sortering", async (fallet) => {
  const { slutkod, skapat } = await korMed(fallet.sortering, fallet.argument);

  expect({ slutkod, skapat }).toEqual({
    slutkod: 0,
    skapat: { ...INGET_SKAPAT, lasbara: [ENHETEN] },
  });
});
