// Röktestet i testmiljön efter en driftsättning, med `make rok` (specs/001-arbetssatt/research/R23
// och specs/002-sortering/research/R24, punkt 8 och 12). Det körs i jobbet roktest i driftsatt.yml, aldrig i
// `make check`.
//
// Miljövariablerna: DRIVE_TOKEN är en token med scopet för Drive, DELAD_ENHET den delade enhetens
// id, MOLN_TOKEN en token med scopet cloud-platform och GCP_PROJEKT projektets id. Saknas någon
// fallerar testet innan det anropar något. GITHUB_RUN_ID och GITHUB_RUN_ATTEMPT sätts av GitHub och
// ger filens namn. Beviset skrivs i roktest.json i roten.
import { writeFile } from "node:fs/promises";
import { setTimeout as vanta } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import type { Klockan } from "../hjalp/anrop.ts";
import { korRoktestet, type Uppdraget } from "../hjalp/roktest.ts";

const BEVISET = fileURLToPath(new URL("../../roktest.json", import.meta.url));
/**
 * All väntan avbryts 270 sekunder efter starten, och städningen är ett anrop på högst 15 sekunder.
 * Gränsen ligger inom de 300 sekunderna i `make rok` (R24 punkt 12).
 */
const TESTETS_GRANS_MS = 290_000;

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

const klocka: Klockan = {
  nu: () => new Date(),
  vanta: (ms) => vanta(ms),
  grans: (ms) => AbortSignal.timeout(ms),
};

const uppdraget = (): Uppdraget => ({
  drive: { token: kravd("DRIVE_TOKEN"), enhet: kravd("DELAD_ENHET"), hamta: fetch, klocka },
  molnet: {
    token: kravd("MOLN_TOKEN"),
    projekt: kravd("GCP_PROJEKT"),
    hamta: fetch,
    klocka,
  },
  filnamn: filnamnet(),
});

test(
  "en fil i Osorterat i testmiljön sorteras av jobbet till rätt mapp, med driftposterna och revisionsraden",
  async () => {
    const { bevis, felen } = await korRoktestet(uppdraget());
    await writeFile(BEVISET, `${JSON.stringify(bevis, null, 2)}\n`);

    expect(felen.map(({ message }) => message)).toEqual([]);
    expect(bevis.utfall).toBe("godkänt");
  },
  TESTETS_GRANS_MS,
);
