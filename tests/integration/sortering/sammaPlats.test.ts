// Flera låtar som vill ha samma plats när en av dem väntar på nya genrer: den som skapades först får
// platsen, utom när en signerad låt skapar genren (T219, R15 punkt 5 och R26 punkt 7 i
// specs/002-sortering).
import { expect, test } from "vitest";

import { enhetMed, mp3, signerad, sokvagarna } from "../../hjalp/acceptans.ts";
import { mappId, type DriveIMinnet, type NyFil } from "../../hjalp/driveIMinnet.ts";
import { signaturen } from "../../hjalp/genrefacit.ts";
import { korIngangen, korMotMinnet } from "../../hjalp/jobbkorning.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import { paborjade, platserna } from "../../hjalp/nyaGenrer.ts";

const LATEN = { artist: "Ture Turbot", titel: "Natt" };
const ORKESTER = { ...LATEN, genre: "1 HOUSE ORKESTER" };
const DAG = { ...LATEN, titel: "Dag" };

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

const KORNINGARNA = [
  { korningen: "körning", argument: [] },
  { korningen: "provkörning", argument: ["--prov"] },
];

/** En annan inspelning med samma taggar, direkt i Osorterat och skapad efter de andra. */
const senare = (taggar: typeof ORKESTER): NyFil =>
  mp3("senare.mp3", taggar, {
    innehall: ljudfil("mp3", { egen: taggar, ljudbyte: 8_000 }),
    ...skapadKlockan("10"),
  });

/** En enhet med mapparna Skivor, House och House/Orkester i Osorterat. */
const enheten = (...filerna: readonly NyFil[]): DriveIMinnet =>
  enhetMed(...filerna)
    .laggMapp("skivor", "Skivor", mappId("Osorterat"))
    .laggMapp("house", "House", mappId("Osorterat"))
    .laggMapp("orkester", "Orkester", "house");

const kor = async (drive: DriveIMinnet, argument: readonly string[] = []) => {
  const { slutkod, revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });
  expect(slutkod).toBe(0);
  return platserna(revisionsrader);
};

/** Den äldre låten väntar, eftersom mappen den ligger i inte är en känd genre. */
const VANTANDE = [
  { mappen: "Skivor", foralder: "skivor", genre: "Pop", platsen: "Sorterat/Pop" },
  { mappen: "House/Orkester", foralder: "orkester", genre: "House", platsen: "Sorterat/House" },
];

const medVantande = ({ foralder, genre }: (typeof VANTANDE)[number]): DriveIMinnet =>
  enheten(
    mp3("vantar.mp3", { ...LATEN, genre }, { foralder, ...skapadKlockan("08") }),
    senare({ ...LATEN, genre }),
    mp3("annan.mp3", { ...DAG, genre }, skapadKlockan("11")),
  );

test.each(KORNINGARNA.flatMap((en) => VANTANDE.map((fall) => ({ ...en, ...fall }))))(
  "en låt väntar på den äldre i $mappen som vill ha samma plats i en $korningen",
  async ({ argument, ...fall }) => {
    expect(await kor(medVantande(fall), argument)).toEqual([
      ["fil-annan.mp3", fall.platsen],
      ["fil-vantar.mp3", fall.platsen],
      ["fil-senare.mp3", "Manuell hantering"],
    ]);
  },
);

test.each(VANTANDE)("omkörningen ändrar inget när den äldre låg i $mappen", async (fall) => {
  const drive = medVantande(fall);
  await kor(drive);
  const efterForsta = drive.ogonblicksbild();

  const omkorningen = await kor(drive);

  expect(efterForsta).toContainEqual(
    expect.objectContaining({ id: "fil-vantar.mp3", namn: "Ture Turbot - Natt.mp3" }),
  );
  expect(omkorningen).toEqual([]);
  expect(drive.ogonblicksbild()).toEqual(efterForsta);
});

test.each(KORNINGARNA)(
  "den som väntade får platsen när den äldre hamnar i en ny genre i samma $korningen",
  async ({ argument }) => {
    const drive = enheten(
      mp3(
        "vantar.mp3",
        { ...LATEN, genre: "House" },
        { foralder: "orkester", ...skapadKlockan("08") },
      ),
      senare({ ...LATEN, genre: "House" }),
      signerad("signerad.mp3", { ...ORKESTER, titel: "Dag" }, skapadKlockan("11")),
    );

    expect(await kor(drive, argument)).toEqual([
      ["fil-signerad.mp3", "Sorterat/House/Orkester"],
      ["fil-vantar.mp3", "Sorterat/House/Orkester"],
      ["fil-senare.mp3", "Sorterat/House"],
    ]);
  },
);

test.each(KORNINGARNA)(
  "den signerade låten som skapar genren får platsen före en äldre osignerad i en $korningen",
  async ({ argument }) => {
    const drive = enheten(
      mp3("osignerad.mp3", ORKESTER, skapadKlockan("08")),
      signerad("signerad.mp3", ORKESTER, skapadKlockan("09")),
    );

    expect(await kor(drive, argument)).toEqual([
      ["fil-signerad.mp3", "Sorterat/House/Orkester"],
      ["fil-osignerad.mp3", "Manuell hantering"],
    ]);
  },
);

test.each(KORNINGARNA)(
  "av två signerade låtar med samma nya genre får den äldre i en vanlig mapp platsen i en $korningen",
  async ({ argument }) => {
    const drive = enheten(
      signerad("aldre.mp3", ORKESTER, { foralder: "skivor", ...skapadKlockan("08") }),
      signerad("yngre.mp3", ORKESTER, {
        innehall: ljudfil("mp3", {
          egen: { ...ORKESTER, signatur: signaturen(ORKESTER.genre) },
          ljudbyte: 8_000,
        }),
        ...skapadKlockan("09"),
      }),
    );

    const { slutkod, revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });

    expect(slutkod).toBe(0);
    expect(paborjade(revisionsrader)).toEqual([
      expect.objectContaining({
        filId: "fil-aldre.mp3",
        mappEfter: "Sorterat/House/Orkester",
        nyGenre: "House/Orkester",
      }),
      expect.objectContaining({
        filId: "fil-yngre.mp3",
        mappEfter: "Manuell hantering",
        skal: { typ: "krock", text: "krock med House/Orkester/Ture Turbot - Natt.mp3" },
      }),
    ]);
  },
);

// Undantaget gäller bara låten som skapar genren. När den finns gäller ordningen igen.
test.each(
  KORNINGARNA.flatMap((en) => [
    { ...en, sort: "signerad", egen: { ...ORKESTER, signatur: signaturen(ORKESTER.genre) } },
    { ...en, sort: "osignerad", egen: ORKESTER },
  ]),
)(
  "en $sort låt efter den som skapade genren tar inte en äldre låts plats i en $korningen",
  async ({ argument, egen }) => {
    const drive = enheten(
      mp3("aldst.mp3", ORKESTER, skapadKlockan("08")),
      signerad("skapar.mp3", { ...ORKESTER, titel: "Dag" }, skapadKlockan("09")),
      mp3("sist.mp3", egen, {
        innehall: ljudfil("mp3", { egen, ljudbyte: 8_000 }),
        ...skapadKlockan("10"),
      }),
    );

    expect(await kor(drive, argument)).toEqual([
      ["fil-skapar.mp3", "Sorterat/House/Orkester"],
      ["fil-aldst.mp3", "Sorterat/House/Orkester"],
      ["fil-sist.mp3", "Manuell hantering"],
    ]);
  },
);

test("ingen fil skrivs över när två låtar vill ha samma plats", async () => {
  const drive = medVantande({
    mappen: "Skivor",
    foralder: "skivor",
    genre: "Pop",
    platsen: "Sorterat/Pop",
  });
  const md5 = new Map(drive.filerna().map((filen) => [filen.sokvag, filen.md5]));

  await korMotMinnet(drive);

  expect(sokvagarna(drive)).toHaveLength(3);
  expect(drive.filerna()).toContainEqual({
    sokvag: "Sorterat/Pop/Ture Turbot - Natt.mp3",
    md5: md5.get("Osorterat/Skivor/vantar.mp3"),
  });
  expect(drive.filerna()).toContainEqual({
    sokvag: "Manuell hantering/senare.mp3",
    md5: md5.get("Osorterat/senare.mp3"),
  });
});
