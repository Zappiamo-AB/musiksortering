// Acceptanstesternas bevis: körningens sammanställning och revisionsrader som JSON (R22 punkt 6).
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const BEVISEN = fileURLToPath(new URL("../../bevis/", import.meta.url));

/** Skriver beviset för scenariot, till exempel `us4_s1`, i `bevis/<scenario>.json`. */
export const sparaBevis = async (scenario: string, bevis: object): Promise<void> => {
  await mkdir(BEVISEN, { recursive: true });
  await writeFile(`${BEVISEN}${scenario}.json`, `${JSON.stringify(bevis, null, 2)}\n`);
};
