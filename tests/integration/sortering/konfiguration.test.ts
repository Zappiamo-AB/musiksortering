// Konfigurationsadaptern läser filerna i config/sortering/ (T077, R20 punkt 1). Innehållet i
// kontraktet, specs/002-sortering/contracts/konfiguration.md, är det som levereras med US1.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, onTestFinished, test } from "vitest";

import { skapaKonfigurationslasare } from "../../../src/sortering/adaptrar/konfiguration.ts";
import { GENRER, INSTALLNINGAR } from "../../hjalp/sortering.ts";

const KATALOGEN = fileURLToPath(new URL("../../../config/sortering/", import.meta.url));

/** En tillfällig katalog med filerna. */
const enKatalog = async (filerna: Readonly<Record<string, string>>): Promise<string> => {
  const katalogen = await mkdtemp(join(tmpdir(), "konfiguration-"));
  onTestFinished(() => rm(katalogen, { recursive: true }));
  await Promise.all(
    Object.entries(filerna).map(([namn, text]) => writeFile(join(katalogen, namn), text)),
  );
  return katalogen;
};

test("genrerna och inställningarna i config/sortering/ är de i kontraktet", async () => {
  expect(await skapaKonfigurationslasare(KATALOGEN).las()).toEqual({
    genrer: GENRER,
    installningar: INSTALLNINGAR,
  });
});

test("filerna lämnas som de står, så att domänens kontroll ser ett okänt fält", async () => {
  const katalogen = await enKatalog({
    "genrer.json": '{"okant":1}',
    "installningar.json": "[]",
  });

  expect(await skapaKonfigurationslasare(katalogen).las()).toEqual({
    genrer: { okant: 1 },
    installningar: [],
  });
});

test.each([
  { fall: "saknas", filerna: { "genrer.json": "{}" } },
  {
    fall: "inte är JSON",
    filerna: { "genrer.json": "{}", "installningar.json": "{" },
  },
])("läsningen kastar ett fel när en fil $fall", async ({ filerna }) => {
  const lasaren = skapaKonfigurationslasare(await enKatalog(filerna));

  await expect(lasaren.las()).rejects.toThrow();
});
