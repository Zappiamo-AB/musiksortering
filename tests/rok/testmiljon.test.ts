// Röktestet i testmiljön efter en driftsättning, med `make rok` (specs/001-arbetssatt/research/R23).
// Det körs i jobbet roktest i driftsatt.yml, aldrig i `make check`.
//
// Miljövariablerna: DRIVE_TOKEN är en token med scopet för Drive och DELAD_ENHET den delade
// enhetens id. Saknas någon fallerar testet innan det anropar Drive. GITHUB_RUN_ID och
// GITHUB_RUN_ATTEMPT sätts av GitHub och ger filens namn. Beviset skrivs i roktest.json i roten.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import { korRoktestet } from "../hjalp/roktest.ts";

const BEVISET = fileURLToPath(new URL("../../roktest.json", import.meta.url));
/** Rymmer fem anrop med sina egna gränser, och ligger inom den totala gränsen i `make rok`. */
const TESTETS_GRANS_MS = 90_000;

/** Värdet, som inte får vara tomt: en saknad miljöhemlighet blir en tom sträng i GitHub. */
const kravd = (namn: string): string => {
  const varde = process.env[namn] ?? "";
  if (varde === "") {
    throw new Error(`Miljövariabeln ${namn} saknas eller är tom`);
  }
  return varde;
};

const filnamnet = (): string => {
  const { GITHUB_RUN_ID: korning = "lokal", GITHUB_RUN_ATTEMPT: forsok = "1" } = process.env;
  return `roktest-${korning}-${forsok}.wav`;
};

test(
  "en fil som läggs i Osorterat i testmiljön har rätt mapp och MD5 i Drive",
  async () => {
    const atkomsten = { token: kravd("DRIVE_TOKEN"), enhet: kravd("DELAD_ENHET"), hamta: fetch };

    const { bevis, felen } = await korRoktestet(atkomsten, {
      filnamn: filnamnet(),
      nu: () => new Date(),
    });
    await writeFile(BEVISET, `${JSON.stringify(bevis, null, 2)}\n`);

    expect(felen.map(({ message }) => message)).toEqual([]);
    expect(bevis.utfall).toBe("godkänt");
  },
  TESTETS_GRANS_MS,
);
