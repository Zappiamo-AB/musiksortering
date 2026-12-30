// Den begränsade körningen genom ingången (T194, US4 scenario 5 och 6 i specs/002-sortering/spec.md,
// FR-022a och R15 punkt 11): hur många låtar som läggs i Sorterat, vilka, och vad som räknas. Allt
// körs med SORTERING=begransad, som i prod före T104. Spärrens tabell prövas i sparren.test.ts och
// ogiltiga antal i ../jobb.test.ts.
import { expect, test } from "vitest";

import { beviset, enhetMed, mp3, sokvagarna, TAGGARNA } from "../../hjalp/acceptans.ts";
import { sparaBevis } from "../../hjalp/bevis.ts";
import { sammanstallningspost } from "../../hjalp/driftposter.ts";
import type { DriveIMinnet, NyFil } from "../../hjalp/driveIMinnet.ts";
import { korIngangen, MILJON, type Jobbkorningen } from "../../hjalp/jobbkorning.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import { StalldKlocka } from "../../hjalp/provkorning.ts";

const KORNINGEN = { korning: "sortering-abc12", prov: false };
const BEGRANSAD = { ...MILJON, SORTERING: "begransad" };

/** En låt med egen titel, och därmed en egen plats, skapad vid timmen dagen före körningen. */
const laten = (namn: string, titel: string, timme: string): NyFil =>
  mp3(`${namn}.mp3`, { ...TAGGARNA, titel }, { skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

const NATT = laten("natt", "Natt", "08");
const DAG = laten("dag", "Dag", "09");
const GRYNING = laten("gryning", "Gryning", "10");
const MORGON = laten("morgon", "Morgon", "11");

/** Id:na efter när filerna skapades (R15 punkt 5). */
const EFTER_SKAPAD = ["fil-natt.mp3", "fil-dag.mp3", "fil-gryning.mp3", "fil-morgon.mp3"];

/**
 * Id:na efter MD5 av id:t, stigande (R15 punkt 11). Summorna börjar med 47b9, be21, f7f6 och fdec och
 * är uträknade för hand med md5sum. De två första är andra filer än de två första efter
 * när de skapades, efter id och i listningen.
 */
const I_SLUMPORDNING = ["fil-morgon.mp3", "fil-dag.mp3", "fil-gryning.mp3", "fil-natt.mp3"];

const platsen = (titel: string): string => `Sorterat/House/Ture Turbot/Ture Turbot - ${titel}.mp3`;

/** De fyra låtarna, listade i en egen ordning. Filerna i `andrade` ersätter dem med samma id. */
const fyraFiler = (...andrade: readonly NyFil[]): DriveIMinnet =>
  enhetMed(GRYNING, MORGON, NATT, DAG, ...andrade);

const kor = (
  drive: DriveIMinnet,
  argument: readonly string[],
  andrat: Partial<Jobbkorningen> = {},
) => korIngangen({ skapaDrive: () => drive, argument, miljo: BEGRANSAD, ...andrat });

interface Raden {
  readonly handelse: string;
  readonly status: string;
  readonly filId: string;
  readonly mappEfter: string;
  readonly namnEfter: string;
}

/** Id och platsen för varje flytt till Sorterat med statusen, i ordningen de gjordes. */
const flyttarna = (revisionsrader: readonly unknown[], status: string) =>
  (revisionsrader as readonly Raden[])
    .filter((raden) => raden.handelse === "flytt" && raden.status === status)
    .map(({ filId, mappEfter, namnEfter }) => ({ filId, plats: `${mappEfter}/${namnEfter}` }));

const idnaI = (flyttar: ReturnType<typeof flyttarna>): string[] =>
  flyttar.map(({ filId }) => filId);

/** Filerna med id:na, med alla uppgifter som Drive har om dem. */
const uppgifterna = (drive: DriveIMinnet, idn: readonly string[]) =>
  drive.ogonblicksbild().filter(({ id }) => idn.includes(id));

// scenario: 002 us4_s5
test("us4_s5: en körning med högst 2 låtar lägger exakt 2 i Sorterat och lämnar resten orörda", async () => {
  const drive = fyraFiler();
  const resten = I_SLUMPORDNING.slice(2);
  const fore = uppgifterna(drive, resten);

  const korningen = await kor(drive, ["--hogst=2"]);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([
    "Osorterat/gryning.mp3",
    "Osorterat/natt.mp3",
    platsen("Dag"),
    platsen("Morgon"),
  ]);
  expect(uppgifterna(drive, resten)).toEqual(fore);
  expect(korningen.sammanstallningar).toEqual([
    sammanstallningspost(KORNINGEN, {
      flyttade: 2,
      manuell: [],
      vantar: 0,
      kvar: 2,
      utfall: "klar",
    }),
  ]);
  await sparaBevis("us4_s5", beviset(korningen));
});

// scenario: 002 us4_s6
test("us4_s6: körningen flyttar samma 2 filer till samma platser som provkörningen visade", async () => {
  const drive = fyraFiler();
  const fore = drive.ogonblicksbild();

  const provkorningen = await kor(drive, ["--prov", "--hogst=2"]);
  const efterProvet = drive.ogonblicksbild();
  const korningen = await kor(drive, ["--hogst=2"]);

  expect([provkorningen.slutkod, korningen.slutkod]).toEqual([0, 0]);
  expect(efterProvet).toEqual(fore);
  expect(provkorningen.sammanstallningar).toEqual([
    expect.objectContaining({ prov: true, flyttade: 2, kvar: 2, utfall: "klar" }),
  ]);
  const visade = flyttarna(provkorningen.revisionsrader, "paborjad");
  expect(visade).toHaveLength(2);
  expect(flyttarna(korningen.revisionsrader, "klar")).toEqual(visade);
  expect(sokvagarna(drive)).toEqual(expect.arrayContaining(visade.map(({ plats }) => plats)));
  await sparaBevis("us4_s6", beviset(provkorningen, korningen));
});

test("nästa omgång tar de följande filerna, i ordning efter MD5 av id:t", async () => {
  const drive = fyraFiler();

  const forsta = await kor(drive, ["--hogst=2"]);
  const andra = await kor(drive, ["--hogst=2"]);

  expect(idnaI(flyttarna(forsta.revisionsrader, "klar"))).toEqual(I_SLUMPORDNING.slice(0, 2));
  expect(idnaI(flyttarna(andra.revisionsrader, "klar"))).toEqual(I_SLUMPORDNING.slice(2));
  expect(andra.sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: 2, kvar: 0, utfall: "klar" }),
  ]);
});

test.each([
  { fall: "en körning", argument: [], status: "klar" },
  { fall: "en provkörning", argument: ["--prov"], status: "paborjad" },
])("utan --hogst tar $fall alla filer efter när de skapades", async ({ argument, status }) => {
  const { revisionsrader } = await kor(fyraFiler(), argument, { miljo: MILJON });

  expect(idnaI(flyttarna(revisionsrader, status))).toEqual(EFTER_SKAPAD);
});

/** Fall där den första filen i slumpordningen, morgon.mp3, inte läggs i Sorterat. */
const RAKNAS_INTE: readonly {
  readonly fall: string;
  readonly drive: () => DriveIMinnet;
  readonly sokvag: string;
  readonly antalen: object;
}[] = [
  {
    fall: "går till Manuell hantering",
    drive: () => fyraFiler(mp3("morgon.mp3", { ...TAGGARNA, genre: "Polka" })),
    sokvag: "Manuell hantering/morgon.mp3",
    antalen: { manuell: [expect.objectContaining({ filId: "fil-morgon.mp3" })], vantar: 0 },
  },
  {
    // Körningen är klockan 08:00 och väntetiden är 5 minuter.
    fall: "väntar",
    drive: () => fyraFiler({ ...MORGON, andrad: new Date("2027-01-10T07:58:00Z") }),
    sokvag: "Osorterat/morgon.mp3",
    antalen: { manuell: [], vantar: 1 },
  },
  {
    fall: "hoppas över före flytten",
    drive: () => {
      const drive = fyraFiler();
      return drive.efterAnrop("lista", () => {
        drive.andra("fil-morgon.mp3", { namn: "nytt.mp3" });
      });
    },
    sokvag: "Osorterat/nytt.mp3",
    antalen: { manuell: [], vantar: 1 },
  },
];

test.each(RAKNAS_INTE)(
  "en fil som $fall räknas inte mot antalet",
  async ({ drive: skapa, sokvag, antalen }) => {
    const drive = skapa();

    const { slutkod, revisionsrader, sammanstallningar } = await kor(drive, ["--hogst=2"]);

    expect(slutkod).toBe(0);
    expect(idnaI(flyttarna(revisionsrader, "klar"))).toEqual(["fil-dag.mp3", "fil-gryning.mp3"]);
    expect(sokvagarna(drive)).toEqual(expect.arrayContaining([sokvag, "Osorterat/natt.mp3"]));
    expect(sammanstallningar).toEqual([
      expect.objectContaining({ ...antalen, flyttade: 2, kvar: 1, utfall: "klar" }),
    ]);
  },
);

test("när antalet är nått flyttas inget mer, inte heller till Manuell hantering", async () => {
  const drive = fyraFiler(mp3("gryning.mp3", { ...TAGGARNA, genre: "Polka" }));

  const { sammanstallningar } = await kor(drive, ["--hogst=2"]);

  expect(sokvagarna(drive)).toEqual([
    "Osorterat/gryning.mp3",
    "Osorterat/natt.mp3",
    platsen("Dag"),
    platsen("Morgon"),
  ]);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: 2, manuell: [], vantar: 0, kvar: 2 }),
  ]);
});

test("av två filer med samma taggar får den första i slumpordningen platsen, fast den andra är äldre", async () => {
  const drive = enhetMed(
    NATT,
    mp3(
      "morgon.mp3",
      {},
      {
        innehall: ljudfil("mp3", { egen: { ...TAGGARNA, titel: "Natt" }, ljudbyte: 8_000 }),
        skapad: new Date("2027-01-09T11:00:00Z"),
      },
    ),
  );
  const md5 = new Map(drive.filerna().map((filen) => [filen.sokvag, filen.md5]));

  const { slutkod, sammanstallningar } = await kor(drive, ["--hogst=2"]);

  expect(slutkod).toBe(0);
  expect(drive.filerna()).toEqual([
    { sokvag: "Manuell hantering/natt.mp3", md5: md5.get("Osorterat/natt.mp3") },
    { sokvag: platsen("Natt"), md5: md5.get("Osorterat/morgon.mp3") },
  ]);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({
      flyttade: 1,
      manuell: [
        {
          filId: "fil-natt.mp3",
          namn: "natt.mp3",
          skal: { typ: "krock", text: "krock med House/Ture Turbot/Ture Turbot - Natt.mp3" },
        },
      ],
      kvar: 0,
    }),
  ]);
});

test("tidsbudgeten gäller också när antalet inte är nått", async () => {
  const klocka = new StalldKlocka();
  const drive = fyraFiler().foreAnrop("flytta fil-morgon.mp3", () => {
    klocka.framMinuter(8);
  });

  const { slutkod, revisionsrader, sammanstallningar } = await kor(drive, ["--hogst=2"], {
    klocka,
  });

  expect(slutkod).toBe(0);
  expect(idnaI(flyttarna(revisionsrader, "klar"))).toEqual(["fil-morgon.mp3"]);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: 1, kvar: 3, utfall: "klar" }),
  ]);
});

// Gränserna i FR-022a, med en fil mer än antalet.
test.each([1, 100])("--hogst=%i är tillåtet och lämnar den sista filen", async (antal) => {
  const filerna = Array.from({ length: antal + 1 }, (_, nummer) =>
    laten(`lat-${nummer.toString()}`, `Titel ${nummer.toString()}`, "12"),
  );
  const drive = enhetMed(...filerna);

  const { slutkod, sammanstallningar } = await kor(drive, [`--hogst=${antal.toString()}`]);

  expect(slutkod).toBe(0);
  expect(sokvagarna(drive).filter((sokvag) => sokvag.startsWith("Sorterat/"))).toHaveLength(antal);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: antal, kvar: 1, utfall: "klar" }),
  ]);
});
