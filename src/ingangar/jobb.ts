// Kompositionsroten för jobbet i Cloud Run: node src/ingangar/jobb.ts [--prov]
// (specs/002-sortering/contracts/jobbet.md). Jobbet skriver än så länge bara driftposterna.
import { parseArgs } from "node:util";

import { skapaDriftlogg } from "../sortering/adaptrar/logg.ts";

// Ett okänt argument ger ett fel, så att ett felskrivet --prov inte blir en vanlig körning.
const { values: argumenten } = parseArgs({
  options: { prov: { type: "boolean", default: false } },
});

const logg = skapaDriftlogg({
  korning: process.env["CLOUD_RUN_EXECUTION"] ?? "lokal",
  prov: argumenten.prov,
  nu: () => new Date(),
  skriv: (text) => {
    process.stdout.write(text);
  },
});

logg.start();
logg.slut(0);
