// Provkörningens genomgång, ordning, revisionsrader och tidsbudget (T075, FR-022, R15 punkt 3, 5
// och 6 och specs/002-sortering/contracts/revisionslogg.md).
import { expect, test } from "vitest";

import { DriveIMinnet, mappId, MAPPARNA } from "../../../hjalp/driveIMinnet.ts";
import {
  driveMed,
  korProvkorningen,
  ljudfilen,
  OSORTERAT,
  SORTERAT,
  StalldKlocka,
} from "../../../hjalp/provkorning.ts";
import { taggarna } from "../../../hjalp/sortering.ts";
import { StyrdLasare, tillsDetArLugnt } from "../../../hjalp/styrdLasare.ts";

const PLATSENS_NAMN = "Ture Turbot - Natt i Linköping.mp3";
const TVA_MINUTER_SEDAN = new Date("2027-01-10T07:58:00Z");

test("en fil som skulle flyttas får en rad med platsen och taggarna som de stod i filen", async () => {
  const { slutkod, rader } = await korProvkorningen({
    drive: driveMed(ljudfilen("natt")),
    taggar: { natt: taggarna({ genrer: ["house "] }) },
  });

  expect(slutkod).toBe(0);
  expect(rader).toEqual([
    {
      handelse: "flytt",
      status: "paborjad",
      filId: "natt",
      namnFore: "natt.mp3",
      namnEfter: PLATSENS_NAMN,
      mappFore: "Osorterat",
      mappEfter: "Sorterat/House/Ture Turbot",
      taggar: { genre: "house ", artist: "Ture Turbot", titel: "Natt i Linköping" },
    },
  ]);
});

test("en fil som skulle till Manuell hantering får en rad med skälet och nästa lediga namn", async () => {
  const drive = driveMed(
    ljudfilen("gammal", { namn: "natt.mp3", foralder: mappId("Manuell hantering") }),
    ljudfilen("natt"),
  );

  const { rader } = await korProvkorningen({ drive, taggar: { natt: null } });

  expect(rader).toEqual([
    expect.objectContaining({
      handelse: "manuell",
      status: "paborjad",
      filId: "natt",
      namnFore: "natt.mp3",
      namnEfter: "natt (2).mp3",
      mappFore: "Osorterat",
      mappEfter: "Manuell hantering",
      skal: { typ: "otolkbar", text: "går inte att tolka" },
    }),
  ]);
});

test.each([
  { fall: "genre", andrat: { genrer: [] }, vantat: { genre: null } },
  { fall: "artist", andrat: { artister: [] }, vantat: { artist: null } },
  { fall: "titel", andrat: { titel: null }, vantat: { titel: null } },
])("en tagg som saknas är null i raden: $fall", async ({ andrat, vantat }) => {
  const { rader } = await korProvkorningen({
    drive: driveMed(ljudfilen("natt")),
    taggar: { natt: taggarna(andrat) },
  });

  expect(rader.map(({ taggar }) => taggar)).toEqual([
    { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping", ...vantat },
  ]);
});

test("flera artistvärden skrivs i raden med kommatecken emellan", async () => {
  const { rader } = await korProvkorningen({
    drive: driveMed(ljudfilen("natt")),
    taggar: { natt: taggarna({ artister: ["Ture Turbot", "Stig Spigg"] }) },
  });

  expect(rader).toEqual([
    expect.objectContaining({
      namnEfter: "Ture Turbot, Stig Spigg - Natt i Linköping.mp3",
      mappEfter: "Sorterat/House/Ture Turbot",
      taggar: {
        genre: "House",
        artist: "Ture Turbot, Stig Spigg",
        titel: "Natt i Linköping",
      },
    }),
  ]);
});

test.each([
  { fall: "inte lästes", namn: "omslag.jpg", skal: "inte-ljud" },
  { fall: "inte gick att tolka", namn: "natt.mp3", skal: "otolkbar" },
])("raden saknar taggar när de $fall", async ({ namn, skal }) => {
  const drive = driveMed(ljudfilen("filen", { namn }));

  const { rader } = await korProvkorningen({ drive, taggar: { filen: null } });

  expect(rader).toEqual([
    expect.objectContaining({ skal: expect.objectContaining({ typ: skal }) as unknown }),
  ]);
  expect(rader[0]).not.toHaveProperty("taggar");
});

test("en fil i en undermapp räknas som en fil i Osorterat och mappen får ingen rad", async () => {
  const drive = driveMed(ljudfilen("natt", { foralder: "inre" }))
    .laggMapp("yttre", "Skivor", OSORTERAT)
    .laggMapp("inre", "2014", "yttre");

  const { rader } = await korProvkorningen({ drive });

  expect(rader).toEqual([
    expect.objectContaining({ filId: "natt", mappFore: "Osorterat/Skivor/2014" }),
  ]);
});

test("bara filerna i Osorterat behandlas", async () => {
  const drive = driveMed(
    ljudfilen("sorterad", { foralder: SORTERAT }),
    ljudfilen("manuell", { foralder: mappId("Manuell hantering") }),
    ljudfilen("dubblett", { foralder: mappId("Dubbletter") }),
    ljudfilen("i-roten", { foralder: mappId("Annat") }),
    ljudfilen("i-fel-osorterat", { foralder: "osorterat-i-annat" }),
  )
    .laggMapp(mappId("Annat"), "Annat")
    .laggMapp("osorterat-i-annat", "Osorterat", mappId("Annat"));

  const { slutkod, rader, lasta } = await korProvkorningen({ drive });

  expect(slutkod).toBe(0);
  expect(rader).toEqual([]);
  expect(lasta).toEqual([]);
});

test("en plats som är upptagen i Sorterat ger en krock", async () => {
  const drive = driveMed(
    ljudfilen("sorterad", { namn: PLATSENS_NAMN, foralder: "artisten" }),
    ljudfilen("natt"),
  )
    .laggMapp("genren", "House", SORTERAT)
    .laggMapp("artisten", "Ture Turbot", "genren");

  const { rader } = await korProvkorningen({ drive });

  expect(rader).toEqual([
    expect.objectContaining({
      handelse: "manuell",
      filId: "natt",
      skal: { typ: "krock", text: `krock med House/Ture Turbot/${PLATSENS_NAMN}` },
    }),
  ]);
});

test("en fil i Sorterat med mapp och namn i NFD ger en krock med samma låt i NFC", async () => {
  const drive = driveMed(
    ljudfilen("sorterad", { namn: "Björn - Kväll.mp3".normalize("NFD"), foralder: "artisten" }),
    ljudfilen("kvall"),
  )
    .laggMapp("genren", "House", SORTERAT)
    .laggMapp("artisten", "Björn".normalize("NFD"), "genren");
  const taggar = {
    kvall: taggarna({ artister: ["Björn".normalize("NFC")], titel: "Kväll".normalize("NFC") }),
  };

  const { rader } = await korProvkorningen({ drive, taggar });

  expect(rader.map(({ skal }) => skal?.typ)).toEqual(["krock"]);
});

test("av två filer med samma låt i NFC och NFD får den första platsen och den andra blir en krock", async () => {
  const laten = (kodningen: string) =>
    taggarna({ artister: ["Björn".normalize(kodningen)], titel: "Kväll".normalize(kodningen) });

  const { rader } = await korProvkorningen({
    drive: driveMed(ljudfilen("a"), ljudfilen("b")),
    taggar: { a: laten("NFD"), b: laten("NFC") },
  });

  expect(rader.map(({ filId, skal }) => [filId, skal?.typ])).toEqual([
    ["a", undefined],
    ["b", "krock"],
  ]);
});

test("filerna behandlas efter när de skapades och sedan id, och den första får platsen", async () => {
  const TIDIGT = new Date("2027-01-09T08:00:00Z");
  const drive = driveMed(
    ljudfilen("a", { skapad: new Date("2027-01-09T09:00:00Z") }),
    ljudfilen("c", { skapad: TIDIGT }),
    ljudfilen("b", { skapad: TIDIGT }),
  );

  const { rader } = await korProvkorningen({ drive });

  expect(rader.map(({ filId, handelse }) => [filId, handelse])).toEqual([
    ["b", "flytt"],
    ["c", "manuell"],
    ["a", "manuell"],
  ]);
});

test("taggarna läses bara för filer där de behövs för beslutet", async () => {
  const drive = driveMed(
    ljudfilen("natt"),
    { id: "dokument", namn: "x.mp3", foralder: OSORTERAT },
    ljudfilen("omslag", { namn: "omslag.jpg" }),
    ljudfilen("paket", { namn: "paket.zip" }),
    ljudfilen("ny", { skapad: TVA_MINUTER_SEDAN }),
  );

  const { lasta } = await korProvkorningen({ drive });

  expect(lasta).toEqual(["natt"]);
});

test("en fil som väntar får ingen rad och räknas i sammanställningen", async () => {
  const drive = driveMed(
    ljudfilen("natt"),
    ljudfilen("ny", { andrad: TVA_MINUTER_SEDAN }),
    ljudfilen("paket", { namn: "paket.zip" }),
  );

  const { rader, sammanstallningar } = await korProvkorningen({ drive });

  expect(rader.map(({ filId }) => filId)).toEqual(["natt"]);
  expect(sammanstallningar).toEqual([
    { flyttade: 1, manuell: [], vantar: 2, kvar: 0, utfall: "klar" },
  ]);
});

test("filerna till Manuell hantering står i sammanställningen i ordning, med namnet i Osorterat", async () => {
  const drive = driveMed(
    ljudfilen("gammal", { namn: "a.mp3", foralder: mappId("Manuell hantering") }),
    ljudfilen("b", { namn: "omslag.jpg", skapad: new Date("2027-01-09T09:00:00Z") }),
    ljudfilen("a", { skapad: new Date("2027-01-09T08:00:00Z") }),
    ljudfilen("natt"),
  );

  const { sammanstallningar } = await korProvkorningen({ drive, taggar: { a: null } });

  expect(sammanstallningar).toEqual([
    {
      flyttade: 1,
      manuell: [
        { filId: "a", namn: "a.mp3", skal: { typ: "otolkbar", text: "går inte att tolka" } },
        { filId: "b", namn: "omslag.jpg", skal: { typ: "inte-ljud", text: "inte ett ljudformat" } },
      ],
      vantar: 0,
      kvar: 0,
      utfall: "klar",
    },
  ]);
});

test("en körning utan filer i Osorterat är klar", async () => {
  const { slutkod, sammanstallningar, felposter } = await korProvkorningen({});

  expect(slutkod).toBe(0);
  expect(sammanstallningar).toEqual([
    { flyttade: 0, manuell: [], vantar: 0, kvar: 0, utfall: "klar" },
  ]);
  expect(felposter).toEqual([]);
});

test("efter tidsbudgeten tas inga nya filer, men filen som pågår avslutas", async () => {
  const klocka = new StalldKlocka();
  const lasaren = new StyrdLasare();
  const drive = driveMed(ljudfilen("a"), ljudfilen("b"), ljudfilen("c"));
  const korningen = korProvkorningen({ drive, tagglasare: lasaren }, klocka);
  await tillsDetArLugnt();

  klocka.framMinuter(5);
  await lasaren.klar("a");
  klocka.framMinuter(5);
  await lasaren.klar("b");
  await lasaren.resten();
  const { slutkod, rader, sammanstallningar } = await korningen;

  expect(slutkod).toBe(0);
  expect(rader.map(({ filId }) => filId)).toEqual(["a", "b"]);
  expect(sammanstallningar).toEqual([
    { flyttade: 2, manuell: [], vantar: 0, kvar: 1, utfall: "klar" },
  ]);
});

/** En Drive där genomgången tar så många minuter. */
class LangsamDrive extends DriveIMinnet {
  readonly #klocka: StalldKlocka;

  constructor(klocka: StalldKlocka) {
    super();
    this.#klocka = klocka;
  }

  override lista() {
    this.#klocka.framMinuter(9);
    return super.lista();
  }
}

test("genomgången räknas i tidsbudgeten", async () => {
  const klocka = new StalldKlocka();
  const drive = new LangsamDrive(klocka).medMapparna().laggFil(ljudfilen("natt"));

  const { slutkod, rader, sammanstallningar } = await korProvkorningen({ drive }, klocka);

  expect(slutkod).toBe(0);
  expect(rader).toEqual([]);
  expect(sammanstallningar).toEqual([
    { flyttade: 0, manuell: [], vantar: 0, kvar: 1, utfall: "klar" },
  ]);
});

test.each(["Manuell hantering", "Dubbletter"])(
  "en provkörning går klart utan mappen %s och skapar den inte",
  async (saknad) => {
    const drive = new DriveIMinnet()
      .medMapparna(MAPPARNA.filter((namn) => namn !== saknad))
      .laggFil(ljudfilen("natt"));
    const fore = drive.ogonblicksbild();

    const { slutkod, rader } = await korProvkorningen({ drive, taggar: { natt: null } });

    expect(slutkod).toBe(0);
    expect(rader).toEqual([expect.objectContaining({ mappEfter: "Manuell hantering" })]);
    expect(drive.ogonblicksbild()).toEqual(fore);
  },
);
