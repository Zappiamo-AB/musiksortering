// Kontrollen av config/sortering/ i make check: node src/ingangar/konfigurationskontroll.ts
// (R20 punkt 3 i specs/002-sortering, FR-013). Skriver en rad per fel och slutar då med kod 1.
import { readFile } from "node:fs/promises";

import { kontrolleraKonfigurationen } from "../sortering/doman/konfiguration.ts";

const KATALOGEN = new URL("../../config/sortering/", import.meta.url);

const las = async (filen: string): Promise<unknown> =>
  JSON.parse(await readFile(new URL(filen, KATALOGEN), "utf8"));

const svaret = kontrolleraKonfigurationen({
  genrer: await las("genrer.json"),
  installningar: await las("installningar.json"),
});

if (svaret.giltig) {
  console.log("Konfigurationen i config/sortering/ följer kontraktet.");
} else {
  console.error(["Konfigurationen i config/sortering/ underkänns:", ...svaret.fel].join("\n- "));
  process.exitCode = 1;
}
