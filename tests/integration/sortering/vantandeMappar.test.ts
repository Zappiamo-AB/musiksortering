// En låt i en mapp i Osorterat som inte i sin helhet är en känd genre avgörs när körningens nya
// genrer är skapade, och 5 OTHER följer genremappen (T219, FR-013a, FR-016a, FR-022a och R26 punkt 7
// i specs/002-sortering).
import { expect, test } from "vitest";

import { enhetMed, mp3, signerad, sokvagarna } from "../../hjalp/acceptans.ts";
import { mappId, type DriveIMinnet, type NyFil } from "../../hjalp/driveIMinnet.ts";
import { korIngangen, korMotMinnet } from "../../hjalp/jobbkorning.ts";
import { paborjade, platserna } from "../../hjalp/nyaGenrer.ts";
import { StalldKlocka } from "../../hjalp/provkorning.ts";

const LATEN = { artist: "Ture Turbot", titel: "Natt" };
const POP = { ...LATEN, genre: "Pop" };
const DAG = { ...LATEN, titel: "Dag" };

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

const KORNINGARNA = [
  { korningen: "körning", argument: [] },
  { korningen: "provkörning", argument: ["--prov"] },
];

/** Lägger till mapparna i varandra i Osorterat. Den innersta får id:t `innerst`. */
const medMappar = (drive: DriveIMinnet, namnen: readonly string[]): DriveIMinnet => {
  const idn = namnen.map((_, djup) =>
    djup === namnen.length - 1 ? "innerst" : `niva-${djup.toString()}`,
  );
  namnen.forEach((namn, djup) => {
    drive.laggMapp(idn[djup] ?? "", namn, idn[djup - 1] ?? mappId("Osorterat"));
  });
  return drive;
};

const enhetMedMappar = (namnen: readonly string[], ...filerna: readonly NyFil[]): DriveIMinnet =>
  medMappar(enhetMed(...filerna), namnen);

/** Mappar som får en ny genres namn i samma körning. House är en genre i listan, men inte Lounge. */
const NYA_GENREMAPPAR = [
  {
    mapparna: ["House", "Orkester"],
    genretaggen: "Pop",
    taggar: POP,
    signerade: "1 HOUSE ORKESTER",
  },
  {
    mapparna: ["house", "orkester"],
    genretaggen: "Pop",
    taggar: POP,
    signerade: "1 HOUSE ORKESTER",
  },
  {
    mapparna: ["House", "Orkester", "Skiva 1"],
    genretaggen: "Pop",
    taggar: POP,
    signerade: "1 HOUSE ORKESTER",
  },
  { mapparna: ["Lounge", "Kväll"], genretaggen: "Pop", taggar: POP, signerade: "4 LOUNGE KVÄLL" },
  {
    mapparna: ["Lounge", "Kväll"],
    genretaggen: "som saknas",
    taggar: LATEN,
    signerade: "4 LOUNGE KVÄLL",
  },
];

const PLATSEN: Readonly<Record<string, string>> = {
  "1 HOUSE ORKESTER": "Sorterat/House/Orkester",
  "4 LOUNGE KVÄLL": "Sorterat/Lounge/Kväll",
};

test.each(KORNINGARNA.flatMap((en) => NYA_GENREMAPPAR.map((fall) => ({ ...en, ...fall }))))(
  "en äldre låt i $mapparna med genretaggen $genretaggen får genren som skapas i samma $korningen",
  async ({ argument, mapparna, taggar, signerade }) => {
    const drive = enhetMedMappar(
      mapparna,
      mp3("i-mappen.mp3", taggar, { foralder: "innerst", ...skapadKlockan("08") }),
      signerad("signerad.mp3", { ...DAG, genre: signerade }, skapadKlockan("09")),
    );

    const { slutkod, revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });

    expect(slutkod).toBe(0);
    expect(platserna(revisionsrader)).toEqual([
      ["fil-signerad.mp3", PLATSEN[signerade]],
      ["fil-i-mappen.mp3", PLATSEN[signerade]],
    ]);
  },
);

const ALDRIG_EN_GENRE = [
  { mapparna: ["House", "Nytt album"], vart: "Sorterat/House" },
  { mapparna: ["Skivor"], vart: "Sorterat/Pop" },
];

test.each(KORNINGARNA.flatMap((en) => ALDRIG_EN_GENRE.map((fall) => ({ ...en, ...fall }))))(
  "en låt i $mapparna, som aldrig blir en genre, går sist till $vart i en $korningen",
  async ({ argument, mapparna, vart }) => {
    const drive = enhetMedMappar(
      mapparna,
      mp3("i-mappen.mp3", POP, { foralder: "innerst", ...skapadKlockan("08") }),
      signerad("signerad.mp3", { ...DAG, genre: "1 HOUSE ORKESTER" }, skapadKlockan("09")),
    );

    const { revisionsrader, sammanstallningar } = await korIngangen({
      skapaDrive: () => drive,
      argument,
    });

    expect(platserna(revisionsrader)).toEqual([
      ["fil-signerad.mp3", "Sorterat/House/Orkester"],
      ["fil-i-mappen.mp3", vart],
    ]);
    expect(sammanstallningar).toEqual([
      expect.objectContaining({ flyttade: 2, manuell: [], vantar: 0, kvar: 0 }),
    ]);
  },
);

// Skivor är ingen genremapp, så den signerade låten skapar genren också när den ligger där.
test.each(KORNINGARNA)(
  "en signerad låt i en vanlig mapp skapar genren före de äldre osignerade i en $korningen",
  async ({ argument }) => {
    const ORKESTER = { ...LATEN, genre: "1 HOUSE ORKESTER" };
    const drive = enhetMedMappar(
      ["Skivor"],
      mp3("osignerad.mp3", ORKESTER, skapadKlockan("08")),
      signerad(
        "signerad.mp3",
        { ...ORKESTER, titel: "Dag" },
        { foralder: "innerst", ...skapadKlockan("09") },
      ),
    );

    const { revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });

    expect(platserna(revisionsrader)).toEqual([
      ["fil-signerad.mp3", "Sorterat/House/Orkester"],
      ["fil-osignerad.mp3", "Sorterat/House/Orkester"],
    ]);
    expect(paborjade(revisionsrader)[0]).toMatchObject({ nyGenre: "House/Orkester" });
  },
);

/** Efter MD5 av id:t (R15 punkt 11) kommer morgon före dag, och morgon är också äldst. */
const medEnVantandeLat = (): DriveIMinnet =>
  enhetMedMappar(
    ["House", "Nytt album"],
    mp3("morgon.mp3", POP, { foralder: "innerst", ...skapadKlockan("08") }),
    mp3("dag.mp3", { ...DAG, genre: "Pop" }, skapadKlockan("09")),
  );

const VANTANDE_KVAR = {
  sokvagar: ["Osorterat/House/Nytt album/morgon.mp3", "Sorterat/Pop/Ture Turbot - Dag.mp3"],
  sammanstallning: { flyttade: 1, manuell: [], vantar: 0, kvar: 1, utfall: "klar" },
};

test("en väntande låt i en mapp ligger kvar när antalet i en begränsad körning är nått", async () => {
  const drive = medEnVantandeLat();

  const { sammanstallningar } = await korIngangen({
    skapaDrive: () => drive,
    argument: ["--hogst=1"],
  });

  expect(sokvagarna(drive)).toEqual(VANTANDE_KVAR.sokvagar);
  expect(sammanstallningar).toEqual([expect.objectContaining(VANTANDE_KVAR.sammanstallning)]);
});

test("en väntande låt i en mapp ligger kvar när tidsbudgeten är slut", async () => {
  const klocka = new StalldKlocka();
  const drive = medEnVantandeLat().foreAnrop("flytta fil-dag.mp3", () => {
    klocka.framMinuter(8);
  });

  const { sammanstallningar } = await korIngangen({ skapaDrive: () => drive, klocka });

  expect(sokvagarna(drive)).toEqual(VANTANDE_KVAR.sokvagar);
  expect(sammanstallningar).toEqual([expect.objectContaining(VANTANDE_KVAR.sammanstallning)]);
});

const OTHER = { ...LATEN, genre: "5 OTHER" };
const MED_OCH_UTAN_SIGNATUR = [
  { signaturen: "med signatur", lagg: signerad },
  { signaturen: "utan signatur", lagg: mp3 },
];

test.each(
  MED_OCH_UTAN_SIGNATUR.flatMap((en) =>
    [["Rock"], ["Radio", "Punk"], ["House", "Orkester"]].map((mapparna) => ({ ...en, mapparna })),
  ),
)("5 OTHER $signaturen får genren av genremappen $mapparna", async ({ lagg, mapparna }) => {
  const drive = enhetMedMappar(mapparna, lagg("natt.mp3", OTHER, { foralder: "innerst" }))
    .laggMapp("house", "House", mappId("Sorterat"))
    .laggGenre({ id: "orkester", namn: "Orkester", foralder: "house" });

  const { revisionsrader } = await korMotMinnet(drive);

  expect(platserna(revisionsrader)).toEqual([
    ["fil-natt.mp3", ["Sorterat", ...mapparna].join("/")],
  ]);
  expect(paborjade(revisionsrader)[0]).not.toHaveProperty("nyGenre");
  expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Orkester"]);
});

test.each(MED_OCH_UTAN_SIGNATUR)(
  "5 OTHER $signaturen i en mapp som inte är en genre går till Manuell hantering",
  async ({ lagg }) => {
    const drive = enhetMedMappar(["Skivor"], lagg("natt.mp3", OTHER, { foralder: "innerst" }));

    await korMotMinnet(drive);

    expect(sokvagarna(drive)).toEqual(["Manuell hantering/natt.mp3"]);
    expect(drive.skapadeGenrer()).toEqual([]);
  },
);
