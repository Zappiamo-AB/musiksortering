// Kontrollen av config/sortering/ i make check: node src/ingangar/konfigurationskontroll.ts
// (R20 punkt 3 i specs/002-sortering, FR-013). Skriver en rad per fel och slutar då med kod 1.
import { skapaKonfigurationslasare } from "../sortering/adaptrar/konfiguration.ts";
import { kontrolleraKonfigurationen } from "../sortering/doman/konfiguration.ts";

const svaret = kontrolleraKonfigurationen(await skapaKonfigurationslasare().las());

if (svaret.giltig) {
  console.log("Konfigurationen i config/sortering/ följer kontraktet.");
} else {
  console.error(["Konfigurationen i config/sortering/ underkänns:", ...svaret.fel].join("\n- "));
  process.exitCode = 1;
}
