// Läsningen av taggarna för flera filer samtidigt, medan besluten fattas en fil i taget (T167,
// R15 punkt 3, 5 och 8 i specs/002-sortering).
import { expect, onTestFinished, test } from "vitest";

import { Drivefel } from "../../../../src/sortering/tillampning/portar.ts";
import type { NyFil } from "../../../hjalp/driveIMinnet.ts";
import { driveMed, korProvkorningen, ljudfilen, StalldKlocka } from "../../../hjalp/provkorning.ts";
import { taggarna } from "../../../hjalp/sortering.ts";
import { StyrdLasare, tillsDetArLugnt } from "../../../hjalp/styrdLasare.ts";

const HOGST_SAMTIDIGT = 16;

/** Fler filer än som får läsas samtidigt, i ordningen de behandlas. */
const MANGA = Array.from({ length: 40 }, (_, nummer) => `fil-${(nummer + 10).toString()}`);

/** Startar en provkörning och väntar tills den inte kommer längre utan svar från läsaren. */
const starta = async (...filerna: readonly NyFil[]) => {
  const lasaren = new StyrdLasare();
  const klocka = new StalldKlocka();
  const korningen = korProvkorningen({ drive: driveMed(...filerna), tagglasare: lasaren }, klocka);
  await tillsDetArLugnt();
  return { lasaren, klocka, korningen };
};

type Startad = Awaited<ReturnType<typeof starta>>;

/** Avslutar läsningarna som är kvar och svarar med körningens resultat. */
const avsluta = async ({ lasaren, korningen }: Startad) => {
  await lasaren.resten();
  return korningen;
};

test("16 filer läses samtidigt när det finns fler, och aldrig fler än så", async () => {
  const startad = await starta(...MANGA.map((id) => ljudfilen(id)));

  expect(startad.lasaren.paborjade).toEqual(MANGA.slice(0, HOGST_SAMTIDIGT));

  const { rader } = await avsluta(startad);

  expect(startad.lasaren.flest).toBe(HOGST_SAMTIDIGT);
  expect(rader.map(({ filId }) => filId)).toEqual(MANGA);
});

test("den fil som skapades först får platsen, också när en senare fil läses klart före", async () => {
  const TIDIGT = new Date("2027-01-09T08:00:00Z");
  const startad = await starta(
    ljudfilen("a", { skapad: new Date("2027-01-09T09:00:00Z") }),
    ljudfilen("c", { skapad: TIDIGT }),
    ljudfilen("b", { skapad: TIDIGT }),
  );
  const { lasaren } = startad;
  expect(lasaren.paborjade).toEqual(expect.arrayContaining(["b", "c"]));

  await lasaren.klar("c", taggarna());
  await lasaren.klar("b", taggarna());
  await lasaren.klar("a", taggarna());
  const { rader } = await avsluta(startad);

  expect(rader.map(({ filId, handelse }) => [filId, handelse])).toEqual([
    ["b", "flytt"],
    ["c", "manuell"],
    ["a", "manuell"],
  ]);
});

test("en fil som passerar väntetiden medan andra filer läses får inte 'går inte att tolka'", async () => {
  const startad = await starta(
    ljudfilen("a"),
    ljudfilen("b", { andrad: new Date("2027-01-10T07:58:00Z") }),
    ljudfilen("c"),
  );
  expect(startad.lasaren.paborjade).toEqual(["a", "c"]);

  startad.klocka.framMinuter(4);
  const { sammanstallningar } = await avsluta(startad);

  expect(sammanstallningar).toEqual([
    expect.objectContaining({ manuell: [], kvar: 0, utfall: "klar" }),
  ]);
});

// En tid längre fram än väntetiden räknas inte (R15 punkt 8). Efter två minuter skulle den räknas.
test("tiden när läsningen börjar gäller också för beslutet", async () => {
  const startad = await starta(
    ljudfilen("a"),
    ljudfilen("b", { andrad: new Date("2027-01-10T08:06:00Z") }),
  );
  expect(startad.lasaren.paborjade).toEqual(["a", "b"]);

  startad.klocka.framMinuter(2);
  const { rader } = await avsluta(startad);

  expect(rader.map(({ filId, handelse }) => [filId, handelse])).toEqual([
    ["a", "flytt"],
    ["b", "flytt"],
  ]);
});

test("efter tidsbudgeten börjar ingen ny läsning, och de som pågår används inte", async () => {
  const startad = await starta(...MANGA.map((id) => ljudfilen(id)));
  const { lasaren, klocka } = startad;
  const fore = [...lasaren.paborjade];
  expect(fore.length).toBeGreaterThan(1);

  klocka.framMinuter(8);
  await lasaren.klar("fil-10");
  const { slutkod, rader, sammanstallningar } = await avsluta(startad);

  expect(slutkod).toBe(0);
  expect(lasaren.paborjade).toEqual(fore);
  expect(rader.map(({ filId }) => filId)).toEqual(["fil-10"]);
  expect(sammanstallningar).toEqual([
    { flyttade: 1, manuell: [], dubbletter: [], vantar: 0, kvar: 39, utfall: "klar" },
  ]);
});

// Annars håller omförsöken i dem jobbet igång och skriver driftposter efter `slut` (T171).
test.each([
  {
    fall: "ett fel från Drive",
    handelsen: ({ lasaren }: Startad) =>
      lasaren.misslyckas("b", new Drivefel({ anrop: "files.get", status: 404 })),
    slutkod: 1,
  },
  {
    fall: "tidsbudgeten",
    handelsen: ({ lasaren, klocka }: Startad) => {
      klocka.framMinuter(8);
      return lasaren.klar("b");
    },
    slutkod: 0,
  },
])("läsningarna som pågår avbryts när $fall avslutar körningen", async (fallet) => {
  const startad = await starta(...["a", "b", "c", "d"].map((id) => ljudfilen(id)));
  const { lasaren, korningen } = startad;
  const avbrutna = () => ["c", "d"].map((id) => lasaren.avbruten(id));

  await lasaren.klar("a");
  expect(avbrutna()).toEqual([false, false]);
  await fallet.handelsen(startad);

  expect(await korningen).toMatchObject({ slutkod: fallet.slutkod });
  expect(avbrutna()).toEqual([true, true]);
});

/** Avvisade löften som ingen tog hand om medan testet kördes. */
const ohanteradeFel = (): readonly unknown[] => {
  const felen: unknown[] = [];
  const anteckna = (felet: unknown): void => {
    felen.push(felet);
  };
  process.on("unhandledRejection", anteckna);
  onTestFinished(() => {
    process.off("unhandledRejection", anteckna);
  });
  return felen;
};

const FEL_FOR_A = new Drivefel({ anrop: "files.get", status: 404 });
const FEL_FOR_B = new Drivefel({ anrop: "files.get", status: 503 });

interface Felfallet {
  readonly fall: string;
  /** Det som händer medan a, b och c läses. */
  readonly handelserna: (startad: Startad) => Promise<void>;
  readonly vantat: {
    readonly slutkod: 0 | 1;
    readonly rader: readonly string[];
    readonly kvar: number;
    readonly status: readonly number[];
  };
}

const AVBRUTEN_VID_B = { slutkod: 1, rader: ["a"], kvar: 2, status: [503] } as const;
const AVBRUTEN_VID_A = { slutkod: 1, rader: [], kvar: 3, status: [404] } as const;
const TIDEN_SLUT_EFTER_A = { slutkod: 0, rader: ["a"], kvar: 2, status: [] } as const;

test.each<Felfallet>([
  {
    fall: "avbryter körningen först när filens tur kommer",
    handelserna: async ({ lasaren }) => {
      await lasaren.misslyckas("b", FEL_FOR_B);
      await lasaren.klar("a");
    },
    vantat: AVBRUTEN_VID_B,
  },
  {
    fall: "ändrar inget när en tidigare fil redan har avbrutit körningen",
    handelserna: async ({ lasaren }) => {
      await lasaren.misslyckas("a", FEL_FOR_A);
      await lasaren.misslyckas("b", FEL_FOR_B);
    },
    vantat: AVBRUTEN_VID_A,
  },
  {
    fall: "går inte före felet för en tidigare fil",
    handelserna: async ({ lasaren }) => {
      await lasaren.misslyckas("b", FEL_FOR_B);
      await lasaren.misslyckas("a", FEL_FOR_A);
    },
    vantat: AVBRUTEN_VID_A,
  },
  {
    fall: "avbryter inget när tidsbudgeten tar slut före filens tur",
    handelserna: async ({ lasaren, klocka }) => {
      await lasaren.misslyckas("b", FEL_FOR_B);
      klocka.framMinuter(8);
      await lasaren.klar("a");
    },
    vantat: TIDEN_SLUT_EFTER_A,
  },
  {
    fall: "ändrar inget när tidsbudgeten redan har tagit slut",
    handelserna: async ({ lasaren, klocka }) => {
      klocka.framMinuter(8);
      await lasaren.klar("a");
      await lasaren.misslyckas("b", FEL_FOR_B);
    },
    vantat: TIDEN_SLUT_EFTER_A,
  },
])("ett fel från Drive för en senare fil $fall", async ({ handelserna, vantat }) => {
  const ohanterade = ohanteradeFel();
  const startad = await starta(ljudfilen("a"), ljudfilen("b"), ljudfilen("c"));
  expect(startad.lasaren.paborjade).toEqual(expect.arrayContaining(["a", "b"]));

  await handelserna(startad);
  const { slutkod, rader, sammanstallningar, felposter } = await avsluta(startad);

  expect({
    slutkod,
    rader: rader.map(({ filId }) => filId),
    kvar: sammanstallningar[0]?.kvar,
    status: felposter.map(({ status }) => status),
  }).toEqual(vantat);
  expect(ohanterade).toEqual([]);
});
