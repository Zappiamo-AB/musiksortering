// Ingångens koppling av adaptrarna (T094, specs/002-sortering/contracts/jobbet.md, avsnittet
// Miljövariabler på jobbet i contracts/konfiguration.md och Gemensamma fält i
// contracts/revisionslogg.md): de riktiga adaptrarna för Drive, taggarna och loggen, med Drives API
// utan nät och testernas egen konfiguration. Scenarierna prövas i tests/e2e/sortering/.
import { expect, test } from "vitest";

import { korJobbet } from "../../../src/ingangar/jobb.ts";
import { skapaDrive } from "../../../src/sortering/adaptrar/drive.ts";
import { TAGGARNA } from "../../hjalp/acceptans.ts";
import { driftpost, revisionspost, sammanstallningspost } from "../../hjalp/driftposter.ts";
import { ENHETEN, MAPPARNA, mappId } from "../../hjalp/driveIMinnet.ts";
import { enDrivemiljo, LJUDFILEN, MAPPEN } from "../../hjalp/drivemiljo.ts";
import { JOBBET } from "../../hjalp/falskCloudRun.ts";
import { drivesvar, FalsktDriveApi } from "../../hjalp/falsktDriveApi.ts";
import {
  korIngangen,
  KONFIGURATIONEN,
  MILJON,
  type Jobbkorningen,
} from "../../hjalp/jobbkorning.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import { NU } from "../../hjalp/sortering.ts";

const NYTT_NAMN = "Ture Turbot - Natt i Linköping.mp3";
const INGET_SKAPAT = { lasbara: [], flyttande: [], korningar: [] };

/** Fälten i revisionsraden för natt.mp3, utom de gemensamma och `status`. */
const FLYTTRADEN = {
  handelse: "flytt",
  filId: LJUDFILEN.id,
  namnFore: LJUDFILEN.name,
  namnEfter: NYTT_NAMN,
  mappFore: "Osorterat",
  mappEfter: "Sorterat/House",
  taggar: TAGGARNA,
};

const EN_FLYTTAD = { flyttade: 1, manuell: [], dubbletter: [], vantar: 0, kvar: 0, utfall: "klar" };

/** Omförsöket efter att den första listningen fick 503. */
const OMFORSOKET = {
  severity: "WARNING",
  handelse: "omforsok",
  anrop: "files.list",
  status: 503,
  forsok: 1,
};

/**
 * En fil med samma taggar som natt.mp3 men en annan MD5 i Drive, skapad tidigare. MD5 av id:t börjar med 3dcc, och för
 * natt.mp3 med 0bff, så natt.mp3 är först i en begränsad körning (R15 punkt 11) men inte annars.
 */
const DAGEN = {
  id: "fil-dag",
  name: "dag.mp3",
  createdTime: "2027-01-09T08:00:00.000Z",
  md5Checksum: "fedcba9876543210fedcba9876543210",
};

/** Den delade enheten med mapparna, natt.mp3 och `fler`, där den första listningen får 503. */
const natet = (fler: readonly object[]): FalsktDriveApi => {
  const innehall = ljudfil("mp3", { egen: TAGGARNA });
  const mapparna = MAPPARNA.map((name) => ({ ...MAPPEN, id: mappId(name), name }));
  const natten = {
    ...LJUDFILEN,
    parents: [mappId("Osorterat")],
    size: innehall.length.toString(),
  };
  const resten = fler.map((filen) => ({ ...natten, ...filen }));
  const api = new FalsktDriveApi([...mapparna, natten, ...resten], innehall);
  api.storningarPerMetod.set("files.list", [drivesvar(503)]);
  return api;
};

/** Kör ingången med den riktiga adaptern för Drive, med enheten och driftloggen från ingången. */
const korMotNatet = async (
  korningen: Omit<Jobbkorningen, "skapaDrive">,
  ...fler: readonly object[]
) => {
  const api = natet(fler);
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
  {
    fall: "SORTERING är begransad utan --hogst",
    prov: false,
    andrad: { SORTERING: "begransad" },
  },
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

// Antalet i --hogst (T194, FR-022a, R15 punkt 11). De två filerna har samma plats, så en körning som
// inte slutar efter den första skulle lägga den andra i Manuell hantering.
test.each([
  { sortering: "begransad", argument: ["--hogst=1"] },
  { sortering: "pa", argument: ["--hogst=1"] },
  { sortering: "begransad", argument: ["--prov", "--hogst=1"] },
])("med SORTERING=$sortering når antalet i $argument körningen", async (fallet) => {
  const { slutkod, revisionsrader, sammanstallningar } = await korMotNatet(
    { argument: fallet.argument, miljo: { ...MILJON, SORTERING: fallet.sortering } },
    DAGEN,
  );

  expect(slutkod).toBe(0);
  expect(revisionsrader[0]).toMatchObject({ ...FLYTTRADEN, status: "paborjad" });
  expect(sammanstallningar).toEqual([expect.objectContaining({ ...EN_FLYTTAD, kvar: 1 })]);
});

// Gränserna är 1 och 100. Det finns två filer med samma plats, så 100 tar båda.
test("det största antalet, 100, är tillåtet", async () => {
  const { slutkod, sammanstallningar } = await korMotNatet({ argument: ["--hogst=100"] }, DAGEN);

  expect(slutkod).toBe(0);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({
      flyttade: 1,
      manuell: [expect.objectContaining({ filId: DAGEN.id })],
      kvar: 0,
    }),
  ]);
});

// 1e1 och 0x10 är heltal inom gränserna för Number, men inte skrivna med bara siffror.
test.each(["0", "101", "1e1", "0x10", "2.5", "20st", ""])(
  "antalet '%s' i --hogst ger ett fel innan något har skapats eller skrivits",
  async (antalet) => {
    const skapatEllerSkrivet: string[] = [];
    const anteckna = (vad: string) => (): never => {
      skapatEllerSkrivet.push(vad);
      throw new Error(`${vad} ska inte anropas`);
    };

    const jobbet = korJobbet({
      argument: [`--hogst=${antalet}`],
      miljo: MILJON,
      klocka: { nu: () => NU },
      konfiguration: KONFIGURATIONEN,
      skriv: anteckna("skriv"),
      skapaDrive: anteckna("skapaDrive"),
      skapaFlyttandeDrive: anteckna("skapaFlyttandeDrive"),
      skapaKorningar: anteckna("skapaKorningar"),
    });

    await expect(jobbet).rejects.toThrow("--hogst");
    expect(skapatEllerSkrivet).toEqual([]);
  },
);
