// Filerna i config/sortering/ (R20 punkt 1 i specs/002-sortering). Innehållet kontrolleras i
// domänen, inte här.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Konfigurationslasare } from "../tillampning/portar.ts";

/** Samma plats i repot och i containern. */
const KATALOGEN = fileURLToPath(new URL("../../../config/sortering/", import.meta.url));

export const skapaKonfigurationslasare = (katalogen = KATALOGEN): Konfigurationslasare => {
  const las = async (filen: string): Promise<unknown> =>
    JSON.parse(await readFile(join(katalogen, filen), "utf8"));

  return {
    las: async () => ({
      genrer: await las("genrer.json"),
      installningar: await las("installningar.json"),
    }),
  };
};
