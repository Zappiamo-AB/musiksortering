// Koden når Drive bara med anropen som läser, hämtar ett id, skapar en mapp och flyttar, och aldrig med ett som
// raderar (R16 punkt 3 i specs/002-sortering). Provkörningens klient begär bara läsrätten, och
// klienten som flyttar begär `drive` (R16, avsnittet Scopet).
import { auth } from "@googleapis/drive";
import { beforeAll, expect, test } from "vitest";

import {
  skapaDriveklient,
  skapaFlyttandeDriveklient,
} from "../../../src/sortering/adaptrar/drive.ts";
import { Kodlasaren } from "../../hjalp/driveanrop.ts";

const TILLATNA_METODER = [
  "files.create",
  "files.generateIds",
  "files.get",
  "files.list",
  "files.update",
];
const LASRATTEN = "https://www.googleapis.com/auth/drive.readonly";
const RATTEN_ATT_FLYTTA = "https://www.googleapis.com/auth/drive";
/** För frågan om pågående körningar (R15 punkt 4). */
const MOLNRATTEN = "https://www.googleapis.com/auth/cloud-platform";
const CLOUD_RUN = "https://run.googleapis.com/";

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
  "koden i src/ har bara de tillåtna anropen till Drive, och når inget annat än Cloud Run",
  () => {
    const { metoder, adresser } = kodlasaren.iSrc();

    expect(metoder).toEqual(TILLATNA_METODER);
    expect(adresser.filter((adressen) => !adressen.startsWith(CLOUD_RUN))).toEqual([
      MOLNRATTEN,
      RATTEN_ATT_FLYTTA,
      LASRATTEN,
    ]);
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

test("provkörningens klient begär bara rätten att läsa Drive", () => {
  const kontot = skapaDriveklient().context._options.auth;

  expect(kontot).toBeInstanceOf(auth.Compute);
  expect(kontot).toMatchObject({ scopes: [LASRATTEN] });
});

test("klienten som flyttar begär rätten att ändra Drive", () => {
  const kontot = skapaFlyttandeDriveklient().context._options.auth;

  expect(kontot).toBeInstanceOf(auth.Compute);
  expect(kontot).toMatchObject({ scopes: [RATTEN_ATT_FLYTTA] });
});
