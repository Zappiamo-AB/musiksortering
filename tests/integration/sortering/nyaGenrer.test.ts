// När en signerad låt skapar en genre, mappens märkning och `nyGenre` i revisionsraden, genom
// ingången med taggadaptern och en Drive i minnet (T219, FR-016a och R26 punkt 4, 5 och 8 i
// specs/002-sortering). Scenarierna US2 s9–s14 prövas i tests/e2e/sortering/sortering.test.ts.
import { expect, test } from "vitest";

import { Drivefel } from "../../../src/sortering/tillampning/portar.ts";
import { enhetMed, mp3, signerad, sokvagarna } from "../../hjalp/acceptans.ts";
import { revisionspost } from "../../hjalp/driftposter.ts";
import { mappId, type DriveIMinnet, type NyFil } from "../../hjalp/driveIMinnet.ts";
import { korIngangen, korMotMinnet } from "../../hjalp/jobbkorning.ts";
import { mapparnaISorterat, paborjade } from "../../hjalp/nyaGenrer.ts";

const NATT = { genre: "1 HOUSE ORKESTER", artist: "Ture Turbot", titel: "Natt" };
const KVALL = { ...NATT, titel: "Kväll" };
const SORTERAT = mappId("Sorterat");

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

test("båda raderna för låten som skapar genren har nyGenre, och signaturen loggas inte", async () => {
  const { revisionsrader } = await korMotMinnet(enhetMed(signerad("natt.mp3", NATT)));

  const falten = {
    handelse: "flytt",
    filId: "fil-natt.mp3",
    namnFore: "natt.mp3",
    namnEfter: "Ture Turbot - Natt.mp3",
    mappFore: "Osorterat",
    mappEfter: "Sorterat/House/Orkester",
    taggar: NATT,
    nyGenre: "House/Orkester",
  };
  const korningen = { korning: "sortering-abc12", prov: false };
  expect(revisionsrader).toEqual([
    revisionspost(korningen, { ...falten, status: "paborjad" }),
    revisionspost(korningen, { ...falten, status: "klar" }),
  ]);
});

test.each([
  { korningen: "en körning", argument: [] },
  { korningen: "en provkörning", argument: ["--prov"] },
])("bara den första av två signerade låtar skapar genren i $korningen", async ({ argument }) => {
  const drive = enhetMed(
    signerad("natt.mp3", NATT, skapadKlockan("08")),
    signerad("kvall.mp3", KVALL, skapadKlockan("09")),
  );

  const { revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });

  const raderna = paborjade(revisionsrader);
  expect(raderna.map(({ mappEfter }) => mappEfter)).toEqual([
    "Sorterat/House/Orkester",
    "Sorterat/House/Orkester",
  ]);
  expect(raderna[0]).toMatchObject({ nyGenre: "House/Orkester" });
  expect(raderna[1]).not.toHaveProperty("nyGenre");
});

test("den nya mappen skapas märkt före flytten, och den yttre mappen märks inte", async () => {
  const drive = enhetMed(signerad("natt.mp3", { ...NATT, genre: "4 LOUNGE KVÄLL" }));

  await korMotMinnet(drive);

  expect(drive.anropen.filter((anropet) => /^(?:skapa|marka|flytta)/u.test(anropet))).toEqual([
    "skapaMapp Lounge",
    "skapaMapp Kväll",
    "flytta fil-natt.mp3",
  ]);
  expect(mapparnaISorterat(drive)).toEqual(["Sorterat/Lounge", "Sorterat/Lounge/Kväll"]);
  expect(drive.skapadeGenrer()).toEqual(["Sorterat/Lounge/Kväll"]);
});

test.each([
  { yttre: "House", inre: "Orkester" },
  { yttre: "HOUSE", inre: "orkester" },
])(
  "mappen $yttre/$inre som finns används med sitt skrivsätt och märks före flytten",
  async ({ yttre, inre }) => {
    const drive = enhetMed(signerad("natt.mp3", NATT))
      .laggMapp("yttre", yttre, SORTERAT)
      .laggMapp("inre", inre, "yttre");

    const { slutkod, revisionsrader } = await korMotMinnet(drive);

    expect(slutkod).toBe(0);
    expect(sokvagarna(drive)).toEqual([`Sorterat/${yttre}/${inre}/Ture Turbot - Natt.mp3`]);
    expect(mapparnaISorterat(drive)).toEqual([`Sorterat/${yttre}`, `Sorterat/${yttre}/${inre}`]);
    expect(drive.skapadeGenrer()).toEqual([`Sorterat/${yttre}/${inre}`]);
    expect(drive.anropen.filter((anropet) => /^(?:marka|flytta)/u.test(anropet))).toEqual([
      "markaSomGenre inre",
      "flytta fil-natt.mp3",
    ]);
    expect(paborjade(revisionsrader)).toEqual([
      expect.objectContaining({ nyGenre: `${yttre}/${inre}` }),
    ]);
  },
);

test("en yttre mapp som finns används med sitt skrivsätt när undermappen är ny", async () => {
  const drive = enhetMed(signerad("natt.mp3", { ...NATT, genre: "4 LOUNGE KVÄLL" })).laggMapp(
    "yttre",
    "LOUNGE",
    SORTERAT,
  );

  await korMotMinnet(drive);

  expect(mapparnaISorterat(drive)).toEqual(["Sorterat/LOUNGE", "Sorterat/LOUNGE/Kväll"]);
  expect(drive.skapadeGenrer()).toEqual(["Sorterat/LOUNGE/Kväll"]);
});

test("en skapad genre som finns märks inte igen av en signerad låt", async () => {
  const drive = enhetMed(signerad("natt.mp3", NATT))
    .laggMapp("house", "House", SORTERAT)
    .laggGenre({ id: "orkester", namn: "Orkester", foralder: "house" });

  const { revisionsrader } = await korMotMinnet(drive);

  expect(sokvagarna(drive)).toEqual(["Sorterat/House/Orkester/Ture Turbot - Natt.mp3"]);
  expect(drive.anropen).not.toContain("markaSomGenre orkester");
  expect(paborjade(revisionsrader)[0]).not.toHaveProperty("nyGenre");
});

test.each([
  { fall: "utan artist", andrat: { artist: "" }, text: "artist saknades" },
  { fall: "utan titel", andrat: { titel: "" }, text: "titel saknades" },
  { fall: "utan siffra", andrat: { genre: "Deep House" }, text: "okänd genre: Deep House" },
  { fall: "med 5 OTHER", andrat: { genre: "5 OTHER" }, text: "okänd genre: 5 OTHER" },
  {
    fall: "med två blanksteg i 5 OTHER",
    andrat: { genre: "5  OTHER" },
    text: "okänd genre: 5  OTHER",
  },
])("en signerad låt $fall skapar ingen genre", async ({ andrat, text }) => {
  const drive = enhetMed(signerad("natt.mp3", { ...NATT, ...andrat }));

  const { slutkod, revisionsrader } = await korMotMinnet(drive);

  expect(slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/natt.mp3"]);
  expect(paborjade(revisionsrader)).toEqual([
    expect.objectContaining({ skal: expect.objectContaining({ text }) as unknown }),
  ]);
  expect(mapparnaISorterat(drive)).toEqual([]);
});

test("en signerad låt i en genremapp i Osorterat följer mappen och skapar ingen genre", async () => {
  const drive = enhetMed(signerad("natt.mp3", NATT, { foralder: "rock" })).laggMapp(
    "rock",
    "Rock",
    mappId("Osorterat"),
  );

  const { revisionsrader } = await korMotMinnet(drive);

  expect(mapparnaISorterat(drive)).toEqual(["Sorterat/Rock"]);
  expect(drive.skapadeGenrer()).toEqual([]);
  expect(paborjade(revisionsrader)[0]).not.toHaveProperty("nyGenre");
});

test("en ny undermapp med flera ord får stor första bokstav bara i det första ordet", async () => {
  const drive = enhetMed(signerad("natt.mp3", { ...NATT, genre: "1 HOUSE HIP HOP" }));

  const { revisionsrader } = await korMotMinnet(drive);

  expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Hip hop"]);
  expect(paborjade(revisionsrader)).toEqual([
    expect.objectContaining({ mappEfter: "Sorterat/House/Hip hop", nyGenre: "House/Hip hop" }),
  ]);
});

test("en särskriven signerad genre använder den skapade genren med bindestreck, utan nyGenre", async () => {
  const drive = enhetMed(signerad("natt.mp3", { ...NATT, genre: "1 HOUSE HIP HOP" }))
    .laggMapp("house", "House", SORTERAT)
    .laggGenre({ id: "hiphop", namn: "Hip-hop", foralder: "house" });

  const { revisionsrader } = await korMotMinnet(drive);

  expect(sokvagarna(drive)).toEqual(["Sorterat/House/Hip-hop/Ture Turbot - Natt.mp3"]);
  expect(mapparnaISorterat(drive)).toEqual(["Sorterat/House", "Sorterat/House/Hip-hop"]);
  expect(paborjade(revisionsrader)[0]).not.toHaveProperty("nyGenre");
});

test.each(["1 HOUSE HIP HOP", "3 RADIO HIP HOP"])(
  "en osignerad låt med den särskrivna genren %s går till Manuell hantering",
  async (genre) => {
    const drive = enhetMed(mp3("natt.mp3", { ...NATT, genre }))
      .laggMapp("house", "House", SORTERAT)
      .laggGenre({ id: "hiphop", namn: "Hip-hop", foralder: "house" });

    const { revisionsrader } = await korMotMinnet(drive);

    expect(paborjade(revisionsrader)).toEqual([
      expect.objectContaining({ skal: { typ: "okand-genre", text: `okänd genre: ${genre}` } }),
    ]);
  },
);

test("avbryts körningen efter mappen finns en tom genre, och nästa körning fortsätter", async () => {
  const drive = enhetMed(signerad("natt.mp3", NATT)).foreAnrop("flytta fil-natt.mp3", () => {
    throw new Drivefel({ anrop: "files.update", status: 500 });
  });

  const avbruten = await korMotMinnet(drive);
  const efterAvbrottet = { filer: sokvagarna(drive), genrer: drive.skapadeGenrer() };
  const nasta = await korMotMinnet(drive);

  expect([avbruten.slutkod, nasta.slutkod]).toEqual([1, 0]);
  expect(efterAvbrottet).toEqual({
    filer: ["Osorterat/natt.mp3"],
    genrer: ["Sorterat/House/Orkester"],
  });
  expect(sokvagarna(drive)).toEqual(["Sorterat/House/Orkester/Ture Turbot - Natt.mp3"]);
  expect(mapparnaISorterat(drive)).toEqual(["Sorterat/House", "Sorterat/House/Orkester"]);
});

test.each([
  { fall: "får ett nytt namn", andringen: { namn: "nytt.mp3" }, kvar: "nytt.mp3" },
  { fall: "får nytt innehåll", andringen: { md5: "pahittad-md5" }, kvar: "signerad.mp3" },
])(
  "en signerad låt som $fall före flytten ligger kvar, men genren är skapad för de andra",
  async ({ andringen, kvar }) => {
    const drive = enhetMed(
      mp3("osignerad.mp3", KVALL, skapadKlockan("08")),
      signerad("signerad.mp3", NATT, skapadKlockan("09")),
    );
    drive.foreAnrop("lasFil fil-signerad.mp3", () => {
      drive.andra("fil-signerad.mp3", andringen);
    });

    const { slutkod, revisionsrader, sammanstallningar } = await korMotMinnet(drive);

    expect(slutkod).toBe(0);
    expect(sokvagarna(drive)).toEqual([
      `Osorterat/${kvar}`,
      "Sorterat/House/Orkester/Ture Turbot - Kväll.mp3",
    ]);
    expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Orkester"]);
    expect(revisionsrader).toEqual(
      ["paborjad", "klar"].map(
        (status) => expect.objectContaining({ status, filId: "fil-osignerad.mp3" }) as unknown,
      ),
    );
    expect(sammanstallningar).toEqual([
      expect.objectContaining({ flyttade: 1, manuell: [], vantar: 1, kvar: 0, utfall: "klar" }),
    ]);
  },
);

/** Mappen House/Orkester är skapad för hand och har redan en fil på platsen för NATT. */
const medUpptagenPlats = (...filerna: readonly NyFil[]): DriveIMinnet =>
  enhetMed(
    ...filerna,
    mp3("upptagen", NATT, { namn: "Ture Turbot - Natt.mp3", foralder: "orkester" }),
  )
    .laggMapp("house", "House", SORTERAT)
    .laggMapp("orkester", "Orkester", "house");

const KROCKEN = { typ: "krock", text: "krock med House/Orkester/Ture Turbot - Natt.mp3" };

test.each([
  { korningen: "körning", argument: [] },
  { korningen: "provkörning", argument: ["--prov"] },
])("en signerad låt som krockar skapar ingen genre i en $korningen", async ({ argument }) => {
  const drive = medUpptagenPlats(
    signerad("natt.mp3", NATT, skapadKlockan("08")),
    mp3("osignerad.mp3", KVALL, skapadKlockan("09")),
  );

  const { slutkod, revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });

  expect(slutkod).toBe(0);
  expect(paborjade(revisionsrader)).toEqual([
    expect.objectContaining({ filId: "fil-natt.mp3", handelse: "manuell", skal: KROCKEN }),
    expect.objectContaining({
      filId: "fil-osignerad.mp3",
      skal: { typ: "okand-genre", text: "okänd genre: 1 HOUSE ORKESTER" },
    }),
  ]);
  expect(drive.skapadeGenrer()).toEqual([]);
  expect(drive.anropen).not.toContain("markaSomGenre orkester");
});

test("nästa signerade låt utan krock skapar genren", async () => {
  const drive = medUpptagenPlats(
    signerad("natt.mp3", NATT, skapadKlockan("08")),
    signerad("kvall.mp3", KVALL, skapadKlockan("09")),
  );

  const { revisionsrader } = await korMotMinnet(drive);

  expect(paborjade(revisionsrader)).toEqual([
    expect.objectContaining({ filId: "fil-natt.mp3", skal: KROCKEN }),
    expect.objectContaining({ filId: "fil-kvall.mp3", nyGenre: "House/Orkester" }),
  ]);
  expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Orkester"]);
});
