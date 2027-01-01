// Körningar som avbryts av ett fel från Drive, genom ingången (T078 och T133, US1 scenario 5 och US4
// scenario 4 i specs/002-sortering/spec.md). Larmets policy prövas i tests/infra/sortering/.
import { expect, test } from "vitest";

import { skapaDrive } from "../../../src/sortering/adaptrar/drive.ts";
import { Drivefel } from "../../../src/sortering/tillampning/portar.ts";
import { beviset, enhetMed, natten } from "../../hjalp/acceptans.ts";
import { sparaBevis } from "../../hjalp/bevis.ts";
import { driftpost, sammanstallningspost } from "../../hjalp/driftposter.ts";
import type { DriveIMinnet } from "../../hjalp/driveIMinnet.ts";
import { FalsktDriveApi, ingetSvar, type Storning } from "../../hjalp/falsktDriveApi.ts";
import { korIngangen, korMotMinnet } from "../../hjalp/jobbkorning.ts";

const KORNINGEN = { korning: "sortering-abc12", prov: false };
const PLATSEN = "Sorterat/House/Ture Turbot - Natt i Linköping.mp3";

const driveSvararInte = (): never => {
  throw new Drivefel({ anrop: "files.update" });
};

/** Kör en körning som avbryts i flytten och sedan en till, och kontrollerar var filen finns. */
const korEfterAvbrottet = async (drive: DriveIMinnet, efterAvbrottet: string) => {
  const [fore] = drive.filerna();

  const avbruten = await korMotMinnet(drive);

  expect(avbruten.slutkod).toBe(1);
  expect(drive.filerna()).toEqual([{ sokvag: efterAvbrottet, md5: fore?.md5 }]);
  expect(avbruten.revisionsrader).toEqual([
    expect.objectContaining({ filId: "fil-natt.mp3", status: "paborjad" }),
  ]);

  const nasta = await korMotMinnet(drive);

  expect(nasta.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([{ sokvag: PLATSEN, md5: fore?.md5 }]);
  return [avbruten, nasta] as const;
};

// scenario: 002 us1_s5
test("us1_s5: en körning som avbryts innan filen har flyttats görs klar av nästa", async () => {
  const drive = enhetMed(natten()).foreAnrop("flytta fil-natt.mp3", driveSvararInte);

  const korningarna = await korEfterAvbrottet(drive, "Osorterat/natt.mp3");

  await sparaBevis("us1_s5_fore_flytten", beviset(...korningarna));
});

// scenario: 002 us1_s5
test("us1_s5: en körning som avbryts när filen precis har flyttats lämnar den på sin plats", async () => {
  const drive = enhetMed(natten()).efterAnrop("flytta fil-natt.mp3", driveSvararInte);

  const korningarna = await korEfterAvbrottet(drive, PLATSEN);

  expect(korningarna[1].revisionsrader).toEqual([]);
  await sparaBevis("us1_s5_efter_flytten", beviset(...korningarna));
});

// scenario: 002 us4_s4
test("us4_s4: svarar Drive inte efter omförsöken slutar jobbet med kod 1 och felet i sammanställningen", async () => {
  const api = new FalsktDriveApi();
  api.storningarPerMetod.set("files.list", Array<Storning>(7).fill(ingetSvar));

  const korningen = await korIngangen({
    skapaDrive: (enhet, driftlogg) =>
      skapaDrive({ enhet, klient: api.klient(), vanta: () => Promise.resolve(), driftlogg }),
  });

  const fel = expect.stringMatching(/\S/) as unknown;
  const omforsoken = [1, 2, 3, 4, 5, 6].map((forsok) =>
    driftpost(KORNINGEN, {
      severity: "WARNING",
      handelse: "omforsok",
      anrop: "files.list",
      forsok,
    }),
  );
  expect(korningen.slutkod).toBe(1);
  expect(korningen.posterna).toEqual([
    driftpost(KORNINGEN, { handelse: "start" }),
    ...omforsoken,
    driftpost(KORNINGEN, { severity: "ERROR", handelse: "fel", anrop: "files.list", fel }),
    sammanstallningspost(KORNINGEN, {
      severity: "ERROR",
      flyttade: 0,
      manuell: [],
      dubbletter: [],
      vantar: 0,
      kvar: 0,
      utfall: "avbruten",
      fel,
    }),
    driftpost(KORNINGEN, { handelse: "slut", slutkod: 1 }),
  ]);
  await sparaBevis("us4_s4", beviset(korningen));
});
