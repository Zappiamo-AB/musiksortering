// Genrerna som tjänsten har skapat, lästa ur märkningen av mapparna i Sorterat, genom ingången med
// en Drive i minnet (T219, FR-003e, FR-013a, FR-016a och R26 punkt 6 i specs/002-sortering).
import { expect, test } from "vitest";

import { enhetMed, mp3, signerad, sokvagarna } from "../../hjalp/acceptans.ts";
import { mappId, type DriveIMinnet, type NyFil } from "../../hjalp/driveIMinnet.ts";
import { korMotMinnet } from "../../hjalp/jobbkorning.ts";
import { mapparnaISorterat, paborjade, platserna } from "../../hjalp/nyaGenrer.ts";

const NATT = { genre: "1 HOUSE ORKESTER", artist: "Ture Turbot", titel: "Natt" };
const SORTERAT = mappId("Sorterat");
const OSORTERAT = mappId("Osorterat");
const TIDIGARE = new Date("2026-11-01T12:00:00Z");
const SENARE = new Date("2026-12-01T12:00:00Z");

/** En enhet med filerna och mappen `Sorterat/House/`, med id:t `house`. */
const enhetMedHouse = (...filerna: readonly NyFil[]): DriveIMinnet =>
  enhetMed(...filerna).laggMapp("house", "House", SORTERAT);

test("en skapad genre direkt i Sorterat känns igen", async () => {
  const drive = enhetMed(mp3("natt.mp3", { ...NATT, genre: "4 LOUNGE" })).laggGenre({
    id: "lounge",
    namn: "Lounge",
    foralder: SORTERAT,
  });

  await korMotMinnet(drive);

  expect(sokvagarna(drive)).toEqual(["Sorterat/Lounge/Ture Turbot - Natt.mp3"]);
});

/** En enhet med en märkt mapp tre nivåer ned, `Sorterat/House/Nytt/Orkester/`. */
const medTreNivaer = (genre: string): DriveIMinnet =>
  enhetMedHouse(mp3("natt.mp3", { ...NATT, genre }))
    .laggMapp("nytt", "Nytt", "house")
    .laggGenre({ id: "orkester", namn: "Orkester", foralder: "nytt" });

test.each([
  {
    fall: "tre nivåer ned",
    genre: NATT.genre,
    drive: () => medTreNivaer(NATT.genre),
  },
  {
    fall: "tre nivåer ned (sökvägen som tagg)",
    genre: "House/Nytt/Orkester",
    drive: () => medTreNivaer("House/Nytt/Orkester"),
  },
  {
    fall: "med / i namnet",
    genre: NATT.genre,
    drive: () =>
      enhetMed(mp3("natt.mp3", NATT)).laggGenre({
        id: "orkester",
        namn: "House/Orkester",
        foralder: SORTERAT,
      }),
  },
  {
    fall: "i Manuell hantering",
    genre: NATT.genre,
    drive: () =>
      enhetMed(mp3("natt.mp3", NATT))
        .laggMapp("annan", "House", mappId("Manuell hantering"))
        .laggGenre({ id: "orkester", namn: "Orkester", foralder: "annan" }),
  },
])("en märkt mapp $fall är ingen genre", async ({ genre, drive: skapa }) => {
  const drive = skapa();

  const { revisionsrader } = await korMotMinnet(drive);

  expect(paborjade(revisionsrader)).toEqual([
    expect.objectContaining({
      skal: { typ: "okand-genre", text: `okänd genre: ${genre}` },
    }),
  ]);
});

/** Mapparna som filen ligger i, den innersta först, med namnen var för sig. */
const mapparnaOver = (drive: DriveIMinnet, id: string): readonly string[] => {
  const filen = drive.ogonblicksbild().find((en) => en.id === id);
  const mappen = drive.ogonblicksbild().find((en) => en.id === filen?.foralder);
  return mappen === undefined ? [] : [mappen.namn, ...mapparnaOver(drive, mappen.id)];
};

// Drive tillåter / i ett mappnamn, så mappen har samma sökväg som genren i två nivåer.
test.each([
  {
    fall: "en signerad låt med en ny genre",
    namn: "House/Orkester",
    filen: signerad("natt.mp3", NATT),
    mapparna: ["Orkester", "House", "Sorterat"],
    skapade: ["Sorterat/House/Orkester"],
  },
  {
    fall: "en osignerad låt med en genre ur listan",
    namn: "Dance/Techno",
    filen: mp3("natt.mp3", { ...NATT, genre: "Dance/Techno" }),
    mapparna: ["Techno", "Dance", "Sorterat"],
    skapade: [],
  },
])(
  "mappen $namn med / i namnet är inte målet för $fall, och den märks inte",
  async ({ namn, filen, mapparna, skapade }) => {
    const drive = enhetMed(filen).laggMapp("snedstreck", namn, SORTERAT);

    const { slutkod } = await korMotMinnet(drive);

    expect(slutkod).toBe(0);
    expect(mapparnaOver(drive, "fil-natt.mp3")).toEqual(mapparna);
    expect(drive.skapadeGenrer()).toEqual(skapade);
    expect(await drive.lasFil("snedstreck")).toMatchObject({ namn, markning: {} });
    expect(drive.anropen).not.toContain("markaSomGenre snedstreck");
  },
);

test.each([
  { forst: "Orkester", sedan: "Orkester" },
  { forst: "ORKESTER", sedan: "Orkester" },
  { forst: "Orkester", sedan: "ORKESTER" },
])(
  "av två mappar för samma genre, $forst och $sedan, gäller den som skapades först",
  async ({ forst, sedan }) => {
    const drive = enhetMedHouse(mp3("natt.mp3", NATT))
      .laggGenre({ id: "senare", namn: sedan, foralder: "house", skapad: SENARE })
      .laggGenre({ id: "tidigare", namn: forst, foralder: "house", skapad: TIDIGARE });
    const fore = drive.mapparna();

    await korMotMinnet(drive);

    expect(await drive.lasFil("fil-natt.mp3")).toMatchObject({ foralder: "tidigare" });
    expect(drive.mapparna()).toEqual(fore);
  },
);

test("genrelistan går före en skapad genre med samma namn", async () => {
  const drive = enhetMed(mp3("natt.mp3", { ...NATT, genre: "pop" })).laggGenre({
    id: "skapad",
    namn: "POP",
    foralder: SORTERAT,
  });

  const { revisionsrader } = await korMotMinnet(drive);

  expect(platserna(revisionsrader)).toEqual([["fil-natt.mp3", "Sorterat/Pop"]]);
});

test("en skapad genre är en genremapp i Osorterat, och den djupaste avgör", async () => {
  const drive = enhetMedHouse(mp3("natt.mp3", { ...NATT, genre: "Pop" }, { foralder: "inre" }))
    .laggGenre({ id: "orkester", namn: "Orkester", foralder: "house" })
    .laggMapp("yttre", "house", OSORTERAT)
    .laggMapp("inre", "orkester", "yttre");

  const { revisionsrader } = await korMotMinnet(drive);

  expect(platserna(revisionsrader)).toEqual([["fil-natt.mp3", "Sorterat/House/Orkester"]]);
  expect(sokvagarna(drive)).toEqual(["Sorterat/House/Orkester/Ture Turbot - Natt.mp3"]);
});

test("5 OTHER går till Manuell hantering också när Other är en skapad genre", async () => {
  const drive = enhetMed(
    mp3("natt.mp3", { ...NATT, genre: "5 OTHER" }),
    signerad("kvall.mp3", { ...NATT, genre: "5 OTHER", titel: "Kväll" }),
  ).laggGenre({ id: "other", namn: "Other", foralder: SORTERAT });

  await korMotMinnet(drive);

  expect(sokvagarna(drive)).toEqual(["Manuell hantering/kvall.mp3", "Manuell hantering/natt.mp3"]);
});

/** En enhet där tjänsten har skapat House/Orkester och någon sedan har döpt om mappen. */
const medOmdoptMapp = async (...filerna: readonly NyFil[]): Promise<DriveIMinnet> => {
  const drive = enhetMed(signerad("forsta.mp3", { ...NATT, titel: "Första" }));
  await korMotMinnet(drive);
  expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Orkester"]);
  const mappen = drive.ogonblicksbild().find(({ namn }) => namn === "Orkester");
  drive.andra(mappen?.id ?? "genremappen saknas", { namn: "Stråkar" });
  filerna.forEach((filen) => drive.laggFil(filen));
  return drive;
};

test("en omdöpt mapp är en genre med det nya namnet, och inte med det gamla", async () => {
  const drive = await medOmdoptMapp(
    mp3("gammal.mp3", NATT),
    mp3("ny.mp3", { ...NATT, genre: "1 HOUSE STRÅKAR" }),
  );

  await korMotMinnet(drive);

  expect(sokvagarna(drive)).toEqual([
    "Manuell hantering/gammal.mp3",
    "Sorterat/House/Stråkar/Ture Turbot - Första.mp3",
    "Sorterat/House/Stråkar/Ture Turbot - Natt.mp3",
  ]);
});

test("en signerad låt med den gamla taggen skapar den gamla mappen igen efter ett namnbyte", async () => {
  const drive = await medOmdoptMapp(signerad("gammal.mp3", NATT));

  await korMotMinnet(drive);

  expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Orkester", "Sorterat/House/Stråkar"]);
  expect(mapparnaISorterat(drive)).toHaveLength(3);
});
