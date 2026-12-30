// Ingångens koppling av adaptrarna (T094, specs/002-sortering/contracts/jobbet.md, avsnittet
// Miljövariabler på jobbet i contracts/konfiguration.md och Gemensamma fält i
// contracts/revisionslogg.md): de riktiga adaptrarna för Drive, taggarna, konfigurationen och loggen,
// med Drives API utan nät. Scenarierna prövas i tests/e2e/sortering/.
import { expect, test } from "vitest";

import { skapaDrive } from "../../../src/sortering/adaptrar/drive.ts";
import { TAGGARNA } from "../../hjalp/acceptans.ts";
import { driftpost, revisionspost, sammanstallningspost } from "../../hjalp/driftposter.ts";
import { ENHETEN, MAPPARNA, mappId } from "../../hjalp/driveIMinnet.ts";
import { enDrivemiljo, LJUDFILEN, MAPPEN } from "../../hjalp/drivemiljo.ts";
import { JOBBET } from "../../hjalp/falskCloudRun.ts";
import { drivesvar, FalsktDriveApi } from "../../hjalp/falsktDriveApi.ts";
import { korIngangen, MILJON, type Jobbkorningen } from "../../hjalp/jobbkorning.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";

const NYTT_NAMN = "Ture Turbot - Natt i Linköping.mp3";
const INGET_SKAPAT = { lasbara: [], flyttande: [], korningar: [] };

/** Fälten i revisionsraden för natt.mp3, utom de gemensamma och `status`. */
const FLYTTRADEN = {
  handelse: "flytt",
  filId: LJUDFILEN.id,
  namnFore: LJUDFILEN.name,
  namnEfter: NYTT_NAMN,
  mappFore: "Osorterat",
  mappEfter: "Sorterat/House/Ture Turbot",
  taggar: TAGGARNA,
};

const EN_FLYTTAD = { flyttade: 1, manuell: [], vantar: 0, kvar: 0, utfall: "klar" };

/** Omförsöket efter att den första listningen fick 503. */
const OMFORSOKET = {
  severity: "WARNING",
  handelse: "omforsok",
  anrop: "files.list",
  status: 503,
  forsok: 1,
};

/** Den delade enheten med mapparna och natt.mp3, där den första listningen får 503. */
const natet = (): FalsktDriveApi => {
  const innehall = ljudfil("mp3", { egen: TAGGARNA });
  const mapparna = MAPPARNA.map((name) => ({ ...MAPPEN, id: mappId(name), name }));
  const natten = {
    ...LJUDFILEN,
    parents: [mappId("Osorterat")],
    size: innehall.length.toString(),
  };
  const api = new FalsktDriveApi([...mapparna, natten], innehall);
  api.storningarPerMetod.set("files.list", [drivesvar(503)]);
  return api;
};

/** Kör ingången med den riktiga adaptern för Drive, med enheten och driftloggen från ingången. */
const korMotNatet = async (korningen: Omit<Jobbkorningen, "skapaDrive">) => {
  const api = natet();
  const { miljon } = enDrivemiljo(api);
  const svaret = await korIngangen({
    ...korningen,
    skapaDrive: (enhet, driftlogg) => skapaDrive({ ...miljon, enhet, driftlogg }),
  });
  return { ...svaret, api };
};

/** Tiderna i posterna, var och en en gång. */
const tiderna = (posterna: readonly unknown[]): string[] => [
  ...new Set(posterna.map((post) => (post as { readonly tid: string }).tid)),
];

test("en vanlig körning kopplar enheten, Cloud Runs körning och klockan till adaptrarna", async () => {
  const korningen = { korning: JOBBET.korning, prov: false };

  const { slutkod, skapat, posterna, api } = await korMotNatet({
    nu: new Date("2027-02-03T04:05:06Z"),
  });

  expect({ slutkod, skapat }).toEqual({
    slutkod: 0,
    skapat: { lasbara: [], flyttande: [ENHETEN], korningar: [JOBBET] },
  });
  expect(posterna).toEqual([
    driftpost(korningen, { handelse: "start" }),
    driftpost(korningen, OMFORSOKET),
    revisionspost(korningen, { ...FLYTTRADEN, status: "paborjad" }),
    revisionspost(korningen, { ...FLYTTRADEN, status: "klar" }),
    sammanstallningspost(korningen, EN_FLYTTAD),
    driftpost(korningen, { handelse: "slut", slutkod: 0 }),
  ]);
  expect(tiderna(posterna)).toEqual(["2027-02-03T04:05:06.000Z"]);
  expect(api.filerna()).toContainEqual(
    expect.objectContaining({ id: LJUDFILEN.id, name: NYTT_NAMN }),
  );
});

// Utan CLOUD_RUN_EXECUTION är körningen `lokal` i varje post.
test("en provkörning behöver bara DELAD_ENHET, får klienten med läsrätt och ändrar inget", async () => {
  const korningen = { korning: "lokal", prov: true };

  const { slutkod, skapat, posterna, api } = await korMotNatet({
    argument: ["--prov"],
    miljo: { DELAD_ENHET: ENHETEN },
  });

  expect({ slutkod, skapat }).toEqual({
    slutkod: 0,
    skapat: { ...INGET_SKAPAT, lasbara: [ENHETEN] },
  });
  expect(posterna).toEqual([
    driftpost(korningen, { handelse: "start" }),
    driftpost(korningen, OMFORSOKET),
    revisionspost(korningen, { ...FLYTTRADEN, status: "paborjad" }),
    sammanstallningspost(korningen, EN_FLYTTAD),
    driftpost(korningen, { handelse: "slut", slutkod: 0 }),
  ]);
  expect(new Set(api.metoderna())).toEqual(new Set(["files.list", "files.get"]));
});

test.each([
  { fall: "SORTERING är av", prov: false, andrad: { SORTERING: "av" } },
  { fall: "GCP_PROJEKT saknas", prov: false, andrad: { GCP_PROJEKT: undefined } },
  { fall: "DELAD_ENHET är tom i en provkörning", prov: true, andrad: { DELAD_ENHET: "" } },
])("när $fall skapas ingen klient, och felet säger vilken variabel", async (fallet) => {
  const { prov, andrad } = fallet;
  const korningen = { korning: JOBBET.korning, prov };
  const [variabeln] = Object.keys(andrad);

  const { slutkod, skapat, posterna, api } = await korMotNatet({
    argument: prov ? ["--prov"] : [],
    miljo: { ...MILJON, ...andrad },
  });

  expect({ slutkod, skapat, anropen: api.anropen }).toEqual({
    slutkod: 1,
    skapat: INGET_SKAPAT,
    anropen: [],
  });
  expect(posterna).toEqual([
    driftpost(korningen, { handelse: "start" }),
    driftpost(korningen, {
      severity: "ERROR",
      handelse: "fel",
      fel: expect.stringContaining(variabeln ?? "") as unknown,
    }),
    driftpost(korningen, { handelse: "slut", slutkod: 1 }),
  ]);
});
