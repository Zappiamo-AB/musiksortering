// Koden når bara Drive med anrop som läser, och klienten begär bara läsrätten (R16 punkt 3 och
// gränsen för PR B i specs/002-sortering/tasks.md, avsnittet Fem PR:er).
//
// PR D lägger till flytten: då utökas TILLATNA_METODER och LASRATTEN byts.
import { auth } from "@googleapis/drive";
import { beforeAll, expect, test } from "vitest";

import { skapaDriveklient } from "../../../src/sortering/adaptrar/drive.ts";
import { Kodlasaren } from "../../hjalp/driveanrop.ts";

const TILLATNA_METODER = ["files.get", "files.list"];
const LASRATTEN = "https://www.googleapis.com/auth/drive.readonly";

/** Ändrande anrop på de sätt som en metod kan nås, och ett förbi klienten. */
const ANDRANDE_KOD = `
import { drive } from "@googleapis/drive";
const klient = drive({ version: "v3" });
await klient.files.update({ fileId: "a" });
await klient.files["delete"]({ fileId: "a" });
const { drives } = klient;
await drives.create({ requestId: "a" });
const kopiera = klient.files.copy;
await kopiera({ fileId: "a" });
const { emptyTrash } = klient.files;
await emptyTrash({});
await fetch(\`https://www.googleapis.com/drive/v3/files/\${"a"}\`, { method: "DELETE" });
await fetch("https://exempel.invalid/filer");
await fetch(\`https://\${"exempel.invalid"}/filer\`);
`;

/** Typerna för hela Drives API läses in en gång, vilket kan ta några sekunder i CI. */
const INLASNINGENS_GRANS_MS = 60_000;

let kodlasaren: Kodlasaren;

beforeAll(() => {
  kodlasaren = new Kodlasaren(ANDRANDE_KOD);
}, INLASNINGENS_GRANS_MS);

test(
  "koden i src/ har inget anrop som ändrar Drive",
  () => {
    expect(kodlasaren.iSrc()).toEqual({ metoder: TILLATNA_METODER, adresser: [LASRATTEN] });
  },
  INLASNINGENS_GRANS_MS,
);

test(
  "ett ändrande anrop hittas hur det än skrivs, så att kontrollen ovan blir röd",
  () => {
    expect(kodlasaren.iDenPahittade()).toEqual({
      metoder: ["drives.create", "files.copy", "files.delete", "files.emptyTrash", "files.update"],
      adresser: [
        "https://",
        "https://exempel.invalid/filer",
        "https://www.googleapis.com/drive/v3/files/",
      ],
    });
  },
  INLASNINGENS_GRANS_MS,
);

test("klienten begär bara rätten att läsa Drive", () => {
  const kontot = skapaDriveklient().context._options.auth;

  expect(kontot).toBeInstanceOf(auth.Compute);
  expect(kontot).toMatchObject({ scopes: [LASRATTEN] });
});
