// Dubbletterna i en körning och en provkörning, i tillämpningen (T105, FR-003a, FR-004a, FR-005a,
// FR-010, FR-022a och FR-023 i specs/002-sortering). Scenariot prövas i tests/e2e/sortering/.
import { expect, test } from "vitest";

import { mappId, type DriveIMinnet, type NyFil } from "../../../hjalp/driveIMinnet.ts";
import { korSorteringen } from "../../../hjalp/korning.ts";
import { driveMed, korProvkorningen, ljudfilen, SORTERAT } from "../../../hjalp/provkorning.ts";
import { taggarna } from "../../../hjalp/sortering.ts";

const PLATSENS_NAMN = "Ture Turbot - Natt i Linköping.mp3";
const INNEHALLET = { innehall: Buffer.from("samma innehåll") };

const KORNINGARNA = [
  { korningen: "körning", kor: korSorteringen, statusarna: ["paborjad", "klar"] },
  { korningen: "provkörning", kor: korProvkorningen, statusarna: ["paborjad"] },
];

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

/** En fil i Osorterat med samma innehåll som de andra likadana. */
const likadan = (id: string, andrat: Partial<NyFil> = {}): NyFil =>
  ljudfilen(id, { ...INNEHALLET, ...andrat });

/** En likadan fil i Sorterat/House. */
const sorterad = (id: string, andrat: Partial<NyFil> = {}): NyFil =>
  likadan(id, { namn: PLATSENS_NAMN, foralder: "genren", ...andrat });

const enhetMedHouse = (...filerna: readonly NyFil[]): DriveIMinnet =>
  driveMed(...filerna).laggMapp("genren", "House", SORTERAT);

const filen = (drive: DriveIMinnet, id: string) =>
  drive.ogonblicksbild().find((en) => en.id === id);

const DUBBLETTRADEN = {
  handelse: "dubblett",
  filId: "natt",
  namnFore: "natt.mp3",
  namnEfter: "natt.mp3",
  mappFore: "Osorterat",
  mappEfter: "Dubbletter",
  skal: { typ: "dubblett", text: `dubblett av House/${PLATSENS_NAMN}` },
  dubblettAv: { filId: "sorterad", sokvag: `Sorterat/House/${PLATSENS_NAMN}` },
};

const TAGGFALLEN = [
  {
    fall: "med taggarna när de gick att läsa",
    taggar: taggarna(),
    vantat: { taggar: { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" } },
  },
  {
    fall: "med null för taggen som saknas",
    taggar: taggarna({ genrer: [] }),
    vantat: { taggar: { genre: null, artist: "Ture Turbot", titel: "Natt i Linköping" } },
  },
  { fall: "utan taggar när de inte gick att tolka", taggar: null, vantat: {} },
];

test.each(KORNINGARNA.flatMap((en) => TAGGFALLEN.map((fall) => ({ ...en, ...fall }))))(
  "en dubblett får sina rader i en $korningen, $fall",
  async ({ kor, statusarna, taggar, vantat }) => {
    const { slutkod, rader, sammanstallningar } = await kor({
      drive: enhetMedHouse(sorterad("sorterad"), likadan("natt")),
      taggar: { natt: taggar },
    });

    expect(slutkod).toBe(0);
    expect(rader).toStrictEqual(
      statusarna.map((status) => ({ ...DUBBLETTRADEN, ...vantat, status })),
    );
    expect(sammanstallningar).toEqual([
      {
        flyttade: 0,
        manuell: [],
        dubbletter: [{ filId: "natt", namn: "natt.mp3", dubblettAv: DUBBLETTRADEN.dubblettAv }],
        vantar: 0,
        kvar: 0,
        utfall: "klar",
      },
    ]);
  },
);

test("dubbletten får nästa lediga namn och behåller innehållet, ändringsdatumet och märkningen", async () => {
  const drive = enhetMedHouse(
    sorterad("sorterad"),
    ljudfilen("gammal", { namn: "natt.mp3", foralder: mappId("Dubbletter") }),
    likadan("natt"),
  );
  const fore = { natt: filen(drive, "natt"), sorterad: filen(drive, "sorterad") };

  const { slutkod, rader } = await korSorteringen({ drive });

  expect(slutkod).toBe(0);
  expect(filen(drive, "natt")).toEqual({
    ...fore.natt,
    foralder: mappId("Dubbletter"),
    namn: "natt (2).mp3",
  });
  expect(filen(drive, "sorterad")).toEqual(fore.sorterad);
  expect(rader.map(({ namnEfter }) => namnEfter)).toEqual(["natt (2).mp3", "natt (2).mp3"]);
});

test("en provkörning med en dubblett ändrar inget i Drive", async () => {
  const drive = enhetMedHouse(sorterad("sorterad"), likadan("natt"));
  const fore = drive.ogonblicksbild();

  const { rader } = await korProvkorningen({ drive });

  expect(rader.map(({ handelse }) => handelse)).toEqual(["dubblett"]);
  expect(drive.ogonblicksbild()).toEqual(fore);
});

test.each([
  {
    fall: "skapades först, fast den har högst id",
    filerna: [
      sorterad("a", { namn: "a.mp3", ...skapadKlockan("09") }),
      sorterad("b", { namn: "b.mp3", ...skapadKlockan("08") }),
    ],
    vantad: { filId: "b", sokvag: "Sorterat/House/b.mp3" },
  },
  {
    fall: "har lägst id när de skapades samtidigt",
    filerna: [
      sorterad("b", { namn: "b.mp3", ...skapadKlockan("08") }),
      sorterad("a", { namn: "a.mp3", ...skapadKlockan("08") }),
    ],
    vantad: { filId: "a", sokvag: "Sorterat/House/a.mp3" },
  },
])("av flera likadana filer i Sorterat anges den som $fall", async ({ filerna, vantad }) => {
  const listningarna = [filerna, filerna.toReversed()];

  const korningarna = await Promise.all(
    listningarna.map((ordnade) =>
      korProvkorningen({ drive: enhetMedHouse(...ordnade, likadan("natt")) }),
    ),
  );

  expect(korningarna.map(({ rader }) => rader.map(({ dubblettAv }) => dubblettAv))).toEqual([
    [vantad],
    [vantad],
  ]);
});

test.each(KORNINGARNA)(
  "av två likadana filer i samma $korningen är den andra en dubblett av den första på dess nya plats",
  async ({ kor }) => {
    const { rader, sammanstallningar } = await kor({
      drive: driveMed(likadan("a", skapadKlockan("09")), likadan("b", skapadKlockan("08"))),
      taggar: { a: taggarna({ titel: "Kväll" }) },
    });

    const dubblettAv = { filId: "b", sokvag: `Sorterat/House/${PLATSENS_NAMN}` };
    expect(
      rader
        .filter(({ status }) => status === "paborjad")
        .map((raden) => [raden.filId, raden.handelse, raden.dubblettAv]),
    ).toEqual([
      ["b", "flytt", undefined],
      ["a", "dubblett", dubblettAv],
    ]);
    expect(sammanstallningar).toEqual([
      expect.objectContaining({
        flyttade: 1,
        dubbletter: [{ filId: "a", namn: "a.mp3", dubblettAv }],
      }),
    ]);
  },
);

test("en fil är ingen dubblett av en likadan fil som hoppades över före flytten", async () => {
  const drive = driveMed(likadan("a"), likadan("b"));
  const vidLasning = (id: string): void => {
    if (id === "a") {
      drive.andra("a", { namn: "nytt.mp3" });
    }
  };

  const { rader, sammanstallningar } = await korSorteringen({ drive, vidLasning });

  expect(rader.map(({ filId, handelse }) => [filId, handelse])).toEqual([
    ["b", "flytt"],
    ["b", "flytt"],
  ]);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: 1, dubbletter: [], vantar: 1 }),
  ]);
});

test.each(["Manuell hantering", "Dubbletter"])(
  "en fil med samma innehåll som en fil i %s är ingen dubblett",
  async (mappen) => {
    const { rader } = await korProvkorningen({
      drive: driveMed(likadan("gammal", { foralder: mappId(mappen) }), likadan("natt")),
    });

    expect(rader.map(({ filId, handelse }) => [filId, handelse])).toEqual([["natt", "flytt"]]);
  },
);

// Efter MD5 av id:t (R15 punkt 11) är ordningen a, c, abc, b.
test.each(KORNINGARNA)(
  "en dubblett räknas inte mot antalet i en begränsad $korningen, och en efter den sista låten ligger kvar",
  async ({ kor }) => {
    const { rader, sammanstallningar } = await kor({
      drive: enhetMedHouse(
        sorterad("sorterad"),
        likadan("a"),
        ljudfilen("c"),
        ljudfilen("abc"),
        likadan("b"),
      ),
      taggar: { c: taggarna({ titel: "c" }), abc: taggarna({ titel: "abc" }) },
      hogst: 1,
    });

    expect(new Set(rader.map(({ filId }) => filId))).toEqual(new Set(["a", "c"]));
    expect(sammanstallningar).toEqual([
      expect.objectContaining({
        flyttade: 1,
        manuell: [],
        dubbletter: [expect.objectContaining({ filId: "a" })],
        kvar: 2,
        utfall: "klar",
      }),
    ]);
  },
);
