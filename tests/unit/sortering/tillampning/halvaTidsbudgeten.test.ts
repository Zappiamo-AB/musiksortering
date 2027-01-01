// När låtar väntar på nya genrer slutar läsningen efter halva tidsbudgeten, så att varje körning
// kommer framåt (R15 punkt 3, R26 punkt 7, FR-016a och SC-004 i specs/002-sortering). Tidsbudgeten är
// 8 minuter. Klockan står still utom när en fil börjar läsas: då går den fram 6 sekunder.
import { expect, test } from "vitest";

import type { Taggar } from "../../../../src/sortering/doman/taggar.ts";
import type { DriveIMinnet } from "../../../hjalp/driveIMinnet.ts";
import { korSorteringen } from "../../../hjalp/korning.ts";
import {
  driveMed,
  korProvkorningen,
  ljudfilen,
  OSORTERAT,
  StalldKlocka,
} from "../../../hjalp/provkorning.ts";
import { NU, taggarna } from "../../../hjalp/sortering.ts";

const MINUTER_PER_LASNING = 0.1;
const HALVA_BUDGETEN = 4;
const HOGST_SAMTIDIGT = 16;

/** Så många filer att läsningen av alla tar 10 minuter. */
const MANGA = Array.from({ length: 100 }, (_, nummer) => `fil-${(nummer + 100).toString()}`);

const KORNINGARNA = [
  { korningen: "körning", kor: korSorteringen },
  { korningen: "provkörning", kor: korProvkorningen },
];

/** Filerna i Osorterat, där de som väljs ligger i mappen Skivor, som inte är en genre. */
const enhetMed = (idn: readonly string[], iSkivor: (id: string) => boolean): DriveIMinnet =>
  driveMed(
    ...idn.map((id) => ljudfilen(id, { foralder: iSkivor(id) ? "skivor" : OSORTERAT })),
  ).laggMapp("skivor", "Skivor", OSORTERAT);

/** Genren Pop och en egen titel, och därmed en egen plats, för varje fil som inte står i `andra`. */
const taggarFor = (idn: readonly string[], andra: Readonly<Record<string, Partial<Taggar>>> = {}) =>
  Object.fromEntries(idn.map((id) => [id, taggarna({ genrer: ["Pop"], titel: id, ...andra[id] })]));

/** Kör och svarar också med när varje läsning började, i minuter från körningens start. */
const korMedLastid = async (
  kor: typeof korSorteringen,
  drive: DriveIMinnet,
  taggar: Readonly<Record<string, Taggar>>,
) => {
  const klocka = new StalldKlocka();
  const lasningarna: number[] = [];
  const vidLasning = (): void => {
    lasningarna.push((klocka.nu().getTime() - NU.getTime()) / 60_000);
    klocka.framMinuter(MINUTER_PER_LASNING);
  };
  const svaret = await kor({ drive, taggar, vidLasning }, klocka);
  const flyttade = svaret.sammanstallningar[0]?.flyttade ?? 0;
  return { ...svaret, lasningarna, flyttade };
};

const alltid = (): boolean => true;
const aldrig = (): boolean => false;

test("två körningar i rad flyttar låtar som väntar, fast alla inte hinner läsas", async () => {
  const drive = enhetMed(MANGA, alltid);

  const forsta = await korMedLastid(korSorteringen, drive, taggarFor(MANGA));
  const andra = await korMedLastid(korSorteringen, drive, taggarFor(MANGA));

  expect([forsta.slutkod, andra.slutkod]).toEqual([0, 0]);
  expect(forsta.flyttade).toBeGreaterThan(0);
  expect(andra.flyttade).toBeGreaterThan(0);
  expect(forsta.sammanstallningar).toEqual([
    expect.objectContaining({ kvar: MANGA.length - forsta.flyttade, utfall: "klar" }),
  ]);
  expect(andra.sammanstallningar).toEqual([
    expect.objectContaining({ kvar: MANGA.length - forsta.flyttade - andra.flyttade }),
  ]);
});

test.each(KORNINGARNA)(
  "ingen läsning börjar efter halva tidsbudgeten när låtar väntar i en $korningen",
  async ({ kor }) => {
    const { lasningarna } = await korMedLastid(kor, enhetMed(MANGA, alltid), taggarFor(MANGA));

    expect(lasningarna.length).toBeGreaterThan(HOGST_SAMTIDIGT);
    expect(Math.max(...lasningarna)).toBeLessThan(HALVA_BUDGETEN);
  },
);

// Den första filen har samma genretagg som den sista, som är signerad men aldrig hinner läsas.
test.each(KORNINGARNA)(
  "de signerade avgörs först av dem som väntar efter halva tidsbudgeten i en $korningen",
  async ({ kor }) => {
    const taggar = taggarFor(MANGA, {
      "fil-100": { genrer: ["1 HOUSE STRÅKAR"] },
      "fil-101": { genrer: ["1 HOUSE ORKESTER"] },
      "fil-105": { genrer: ["1 HOUSE ORKESTER"], signerad: true },
      "fil-199": { genrer: ["1 HOUSE STRÅKAR"], signerad: true },
    });

    const { rader } = await korMedLastid(kor, enhetMed(MANGA, alltid), taggar);

    const paborjade = rader.filter(({ status }) => status === "paborjad");
    expect(paborjade.slice(0, 3).map(({ filId, mappEfter }) => [filId, mappEfter])).toEqual([
      ["fil-105", "Sorterat/House/Orkester"],
      ["fil-100", "Manuell hantering"],
      ["fil-101", "Sorterat/House/Orkester"],
    ]);
  },
);

test.each(KORNINGARNA)(
  "läsningen fortsätter förbi halva tidsbudgeten när ingen låt väntar i en $korningen",
  async ({ kor }) => {
    const idn = MANGA.slice(0, 70);

    const { lasningarna, sammanstallningar } = await korMedLastid(
      kor,
      enhetMed(idn, aldrig),
      taggarFor(idn),
    );

    expect(Math.max(...lasningarna)).toBeGreaterThan(HALVA_BUDGETEN);
    expect(sammanstallningar).toEqual([
      { flyttade: 70, manuell: [], dubbletter: [], vantar: 0, kvar: 0, utfall: "klar" },
    ]);
  },
);

test.each(KORNINGARNA)(
  "en låt som börjar vänta efter halva tidsbudgeten stoppar läsningen och avgörs i en $korningen",
  async ({ kor }) => {
    const VANTAR = "fil-150";
    const drive = enhetMed(MANGA, (id) => id === VANTAR);

    const { lasningarna, rader } = await korMedLastid(kor, drive, taggarFor(MANGA));

    // När filen avgörs har högst 16 läsningar börjat, räknat från den.
    const fore = MANGA.indexOf(VANTAR);
    expect(lasningarna.length).toBeGreaterThan(fore);
    expect(lasningarna.length).toBeLessThanOrEqual(fore + HOGST_SAMTIDIGT);
    expect(rader).toContainEqual(
      expect.objectContaining({ filId: VANTAR, status: "paborjad", mappEfter: "Sorterat/Pop" }),
    );
  },
);
