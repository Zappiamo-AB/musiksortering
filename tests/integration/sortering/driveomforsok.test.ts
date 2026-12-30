// Omförsöken av en ändring i Drive som kan vara gjord fast svaret uteblev (T185, R16 punkt 6,
// "Omförsök av en ändring", i specs/002-sortering). Vilka svar som görs om, och väntan före dem,
// prövas i drive.test.ts.
import type { drive_v3 } from "@googleapis/drive";
import { expect, test } from "vitest";

import { skapaDrive } from "../../../src/sortering/adaptrar/drive.ts";
import type { Drive } from "../../../src/sortering/tillampning/portar.ts";
import { enDrivemiljo, FLYTTEN, kontrolleraDrivefelet, LJUDFILEN } from "../../hjalp/drivemiljo.ts";
import { drivesvar, FalsktDriveApi, ingetSvar, type Storning } from "../../hjalp/falsktDriveApi.ts";

const FLYTT = "files.update";
const LASNING = "files.get";
const HAMTA_ID = "files.generateIds";
const SKAPA = "files.create";

const foraldrafelet = drivesvar(403, "teamDrivesParentLimit");
const idFinns = drivesvar(409, "fileIdInUse");

/** Svaren som inte säger om Drive har gjort ändringen. */
const OVISSA = [
  { svaret: "uteblev", storning: ingetSvar },
  { svaret: "var 503", storning: drivesvar(503) },
];

/** Gör ändringen när de första svaren på metoden är störningarna, som får det falska nätet. */
const medStorningar = async <Svaret>(
  metoden: string,
  storningarna: (api: FalsktDriveApi) => Storning[],
  gor: (adaptern: Drive) => Promise<Svaret>,
) => {
  const api = new FalsktDriveApi([LJUDFILEN]);
  api.storningarPerMetod.set(metoden, storningarna(api));
  const { miljon, omforsoken } = enDrivemiljo(api);
  const [utfallet] = await Promise.allSettled([gor(skapaDrive(miljon))]);
  return { api, utfallet, metoderna: api.metoderna(), omforsoken };
};

const flyttaMed = (storningarna: (api: FalsktDriveApi) => Storning[]) =>
  medStorningar(FLYTT, storningarna, (adaptern) => adaptern.flytta(FLYTTEN));

const skapaMappMed = (storningarna: (api: FalsktDriveApi) => Storning[]) =>
  medStorningar(SKAPA, storningarna, (adaptern) =>
    adaptern.skapaMapp({ namn: "House", foralder: "mapp-sorterat" }),
  );

/** Kontrollerar att filen är flyttad och att svaret är filens uppgifter efter flytten. */
const kontrolleraFlyttad = ({ api, utfallet }: Awaited<ReturnType<typeof flyttaMed>>): void => {
  expect(utfallet).toMatchObject({
    status: "fulfilled",
    value: {
      id: FLYTTEN.id,
      foralder: FLYTTEN.till,
      namn: FLYTTEN.namn,
      md5: LJUDFILEN.md5Checksum,
      andrad: FLYTTEN.andrad,
    },
  });
  expect(api.filerna()).toEqual([
    expect.objectContaining({ id: FLYTTEN.id, name: FLYTTEN.namn, parents: [FLYTTEN.till] }),
  ]);
};

test.each(OVISSA)(
  "en flytt som blev gjord fast svaret $svaret görs inte om, och läsningen är svaret",
  async ({ storning }) => {
    const flytten = await flyttaMed((api) => [api.gjortMen(storning)]);

    kontrolleraFlyttad(flytten);
    expect(flytten.metoderna).toEqual([FLYTT, LASNING]);
  },
);

test.each(OVISSA)(
  "en flytt som inte blev gjord när svaret $svaret görs om efter läsningen",
  async ({ storning }) => {
    const flytten = await flyttaMed(() => [storning]);

    kontrolleraFlyttad(flytten);
    expect(flytten.metoderna).toEqual([FLYTT, LASNING, FLYTT]);
  },
);

test("filen läses före varje omförsök, så att en flytt som blev gjord i det andra räknas", async () => {
  const flytten = await flyttaMed((api) => [drivesvar(503), api.gjortMen(ingetSvar)]);

  kontrolleraFlyttad(flytten);
  expect(flytten.metoderna).toEqual([FLYTT, LASNING, FLYTT, LASNING]);
});

test("en flytt som blir klar sent, så att omförsöket ger 403, räknas som gjord", async () => {
  const flytten = await flyttaMed((api) => [ingetSvar, api.gjortMen(foraldrafelet)]);

  kontrolleraFlyttad(flytten);
  expect(flytten.metoderna).toEqual([FLYTT, LASNING, FLYTT, LASNING]);
});

test("nekas omförsöket med 403 fast filen ligger kvar görs flytten om en gång till", async () => {
  const flytten = await flyttaMed(() => [ingetSvar, foraldrafelet]);

  kontrolleraFlyttad(flytten);
  expect(flytten.metoderna.filter((metoden) => metoden === FLYTT)).toHaveLength(3);
  // Filen läses efter nekandet, före den sista flytten.
  expect(flytten.metoderna.slice(0, 4)).toEqual([FLYTT, LASNING, FLYTT, LASNING]);
  expect(flytten.metoderna.at(-1)).toBe(FLYTT);
  expect(flytten.omforsoken.map(({ anrop, forsok }) => [anrop, forsok])).toEqual([
    [FLYTT, 1],
    [FLYTT, 2],
  ]);
});

/** Filens läge när någon annan har ändrat den medan svaret på flytten uteblev. */
const NAGON_ANNANSTANS: readonly { readonly laget: string; readonly filen: object }[] = [
  { laget: "i en annan mapp", filen: { parents: ["mapp-annan"] } },
  {
    laget: "i målmappen med ett annat namn",
    filen: { parents: [FLYTTEN.till], name: "annat.mp3" },
  },
  { laget: "i papperskorgen, från Osorterat", filen: { trashed: true } },
  {
    laget: "i papperskorgen, från målmappen",
    filen: { trashed: true, parents: [FLYTTEN.till], name: FLYTTEN.namn },
  },
];

/** Ändrar filen i Drive och svarar sedan med störningen. */
const andradMen =
  (api: FalsktDriveApi, filen: drive_v3.Schema$File, storning: Storning): Storning =>
  (fragan) => {
    api.andraFilen(FLYTTEN.id, filen);
    return storning(fragan);
  };

/** När någon annan ändrar filen: under den första flytten eller före omförsöket. */
const NAR_DEN_ANDRAS = [
  {
    nar: "svaret uteblev",
    storningarna: (api: FalsktDriveApi, filen: object) => [andradMen(api, filen, ingetSvar)],
    vantade: [FLYTT, LASNING],
  },
  {
    nar: "omförsöket gav 403",
    storningarna: (api: FalsktDriveApi, filen: object) => [
      ingetSvar,
      andradMen(api, filen, foraldrafelet),
    ],
    vantade: [FLYTT, LASNING, FLYTT, LASNING],
  },
];

test.each(
  NAR_DEN_ANDRAS.flatMap((tillfallet) => NAGON_ANNANSTANS.map((en) => ({ ...tillfallet, ...en }))),
)(
  "ligger filen $laget när $nar blir det ett fel, och filen rörs inte igen",
  async ({ filen, storningarna, vantade }) => {
    const { api, utfallet, metoderna } = await flyttaMed((natet) => storningarna(natet, filen));

    kontrolleraDrivefelet(utfallet, FLYTT);
    expect(metoderna).toEqual(vantade);
    expect(api.filerna()).toEqual([{ ...LJUDFILEN, ...filen }]);
  },
);

/** Mapparna med namnet House, med sina id. */
const mapparna = (api: FalsktDriveApi) =>
  api
    .filerna()
    .filter(({ name }) => name === "House")
    .map(({ id }) => id);

/** Id:t i varje försök att skapa mappen. */
const forsoktaId = (api: FalsktDriveApi) =>
  api.anropen
    .filter(({ namn }) => namn === SKAPA)
    .map(({ kropp }) => (kropp as { readonly id?: string }).id);

test.each([
  ...OVISSA.map(({ svaret, storning }) => ({
    fall: `blev skapad fast svaret ${svaret}`,
    storningarna: (api: FalsktDriveApi) => [api.gjortMen(storning)],
  })),
  ...OVISSA.map(({ svaret, storning }) => ({
    fall: `inte blev skapad när svaret ${svaret}`,
    storningarna: () => [storning],
  })),
])("en mapp som $fall finns en gång, med samma id i omförsöket", async ({ storningarna }) => {
  const { api, utfallet, metoderna } = await skapaMappMed(storningarna);

  expect(metoderna).toEqual([HAMTA_ID, SKAPA, SKAPA]);
  const [id] = mapparna(api);
  expect(id).toBeDefined();
  expect(mapparna(api)).toEqual([id]);
  expect(forsoktaId(api)).toEqual([id, id]);
  expect(utfallet).toEqual({ status: "fulfilled", value: id });
});

test("409 på det första försöket att skapa en mapp är ett fel, eftersom inget är skapat", async () => {
  const { utfallet, metoderna } = await skapaMappMed(() => [idFinns]);

  kontrolleraDrivefelet(utfallet, SKAPA);
  expect(utfallet).toMatchObject({ reason: { status: 409 } });
  expect(metoderna).toEqual([HAMTA_ID, SKAPA]);
});
