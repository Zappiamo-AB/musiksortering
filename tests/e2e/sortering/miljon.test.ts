// Det som ingången gör av miljövariablerna i en vanlig körning, och en annan pågående körning (T078,
// R15 punkt 4, specs/002-sortering/contracts/jobbet.md och contracts/konfiguration.md, avsnittet
// Miljövariabler på jobbet).
import { expect, test } from "vitest";

import { enhetMed, natten } from "../../hjalp/acceptans.ts";
import { driftpost, sammanstallningspost } from "../../hjalp/driftposter.ts";
import { ENHETEN } from "../../hjalp/driveIMinnet.ts";
import { JOBBET } from "../../hjalp/falskCloudRun.ts";
import { korIngangen, korMotMinnet, MILJON } from "../../hjalp/jobbkorning.ts";

const KORNINGEN = { korning: "sortering-abc12", prov: false };

test("en vanlig körning får klienten som flyttar och frågar efter jobbets andra körningar", async () => {
  const { slutkod, skapat } = await korMotMinnet(enhetMed());

  expect({ slutkod, skapat }).toEqual({
    slutkod: 0,
    skapat: { lasbara: [], flyttande: [ENHETEN], korningar: [JOBBET] },
  });
});

const VARIABLERNA = [
  "DELAD_ENHET",
  "GCP_PROJEKT",
  "GCP_REGION",
  "CLOUD_RUN_JOB",
  "CLOUD_RUN_EXECUTION",
];

test.each(
  VARIABLERNA.flatMap((variabel) => [
    { variabel, fall: "saknas", varde: undefined },
    { variabel, fall: "är tom", varde: "" },
  ]),
)("utan --prov är det ett fel att $variabel $fall, och Drive rörs inte", async (fallet) => {
  const drive = enhetMed(natten());

  const { slutkod, posterna } = await korIngangen({
    skapaDrive: () => drive,
    miljo: { ...MILJON, [fallet.variabel]: fallet.varde },
  });

  expect({ slutkod, anropen: drive.anropen }).toEqual({ slutkod: 1, anropen: [] });
  expect(posterna).toEqual([
    expect.objectContaining({ logg: "drift", handelse: "start" }),
    expect.objectContaining({
      logg: "drift",
      severity: "ERROR",
      handelse: "fel",
      fel: expect.stringMatching(/\S/) as unknown,
    }),
    expect.objectContaining({ logg: "drift", handelse: "slut", slutkod: 1 }),
  ]);
});

test("pågår en annan körning slutar jobbet med kod 0 utan att röra Drive", async () => {
  const drive = enhetMed(natten());

  const { slutkod, posterna } = await korIngangen({ skapaDrive: () => drive, annanPagar: true });

  expect({ slutkod, anropen: drive.anropen }).toEqual({ slutkod: 0, anropen: [] });
  expect(posterna).toEqual([
    driftpost(KORNINGEN, { handelse: "start" }),
    sammanstallningspost(KORNINGEN, {
      flyttade: 0,
      manuell: [],
      dubbletter: [],
      vantar: 0,
      kvar: 0,
      utfall: "upptagen",
    }),
    driftpost(KORNINGEN, { handelse: "slut", slutkod: 0 }),
  ]);
});
