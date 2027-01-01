// Låtar med en okänd genre avgörs sist, så att en osignerad låt hittar genren som en signerad låt
// skapar i samma körning (T219, FR-016a, FR-022a och R26 punkt 7 och 8 i specs/002-sortering).
import { expect, test } from "vitest";

import { enhetMed, mp3, signerad, sokvagarna } from "../../hjalp/acceptans.ts";
import { korIngangen, korMotMinnet } from "../../hjalp/jobbkorning.ts";
import { platserna } from "../../hjalp/nyaGenrer.ts";
import { StalldKlocka } from "../../hjalp/provkorning.ts";

const ORKESTER = { genre: "1 HOUSE ORKESTER", artist: "Ture Turbot", titel: "Natt" };
const POLKA = { ...ORKESTER, genre: "Polka", titel: "Polka" };
const HOUSE = { ...ORKESTER, genre: "House", titel: "Dag" };

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

const KORNINGARNA = [
  { korningen: "körning", argument: [] },
  { korningen: "provkörning", argument: ["--prov"] },
];

test.each(KORNINGARNA)(
  "en äldre osignerad låt hittar genren som en signerad låt skapar i samma $korningen",
  async ({ argument }) => {
    const drive = enhetMed(
      mp3("osignerad.mp3", { ...ORKESTER, titel: "Kväll" }, skapadKlockan("08")),
      mp3("polka.mp3", POLKA, skapadKlockan("09")),
      signerad("signerad.mp3", ORKESTER, skapadKlockan("10")),
      mp3("house.mp3", HOUSE, skapadKlockan("11")),
    );

    const { slutkod, revisionsrader, sammanstallningar } = await korIngangen({
      skapaDrive: () => drive,
      argument,
    });

    expect(slutkod).toBe(0);
    expect(platserna(revisionsrader)).toEqual([
      ["fil-signerad.mp3", "Sorterat/House/Orkester"],
      ["fil-house.mp3", "Sorterat/House"],
      ["fil-osignerad.mp3", "Sorterat/House/Orkester"],
      ["fil-polka.mp3", "Manuell hantering"],
    ]);
    expect(sammanstallningar).toEqual([
      expect.objectContaining({
        flyttade: 3,
        manuell: [expect.objectContaining({ filId: "fil-polka.mp3" })],
        vantar: 0,
        kvar: 0,
        utfall: "klar",
      }),
    ]);
    const lasningarna = drive.anropen.filter((anropet) => anropet.startsWith("lasIntervall"));
    expect(lasningarna).toHaveLength(new Set(lasningarna).size);
  },
);

test("tar tidsbudgeten slut ligger låtarna med okänd genre kvar i Osorterat och räknas i kvar", async () => {
  const klocka = new StalldKlocka();
  const drive = enhetMed(
    mp3("polka.mp3", POLKA, skapadKlockan("08")),
    mp3("house.mp3", HOUSE, skapadKlockan("09")),
  ).foreAnrop("flytta fil-house.mp3", () => {
    klocka.framMinuter(8);
  });

  const { slutkod, sammanstallningar } = await korIngangen({ skapaDrive: () => drive, klocka });

  expect(slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([
    "Osorterat/polka.mp3",
    "Sorterat/House/Ture Turbot - Dag.mp3",
  ]);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: 1, manuell: [], vantar: 0, kvar: 1, utfall: "klar" }),
  ]);
});

/**
 * Fyra låtar. Efter MD5 av id:t (R15 punkt 11) är ordningen morgon, dag, gryning och natt, som i
 * tests/e2e/sortering/begransadKorning.test.ts.
 */
const fyraLatar = () =>
  enhetMed(
    mp3("morgon.mp3", POLKA),
    mp3("dag.mp3", { ...ORKESTER, titel: "Dag" }),
    signerad("gryning.mp3", ORKESTER),
    mp3("natt.mp3", HOUSE),
  );

test.each(KORNINGARNA)(
  "när antalet är nått i en begränsad $korningen går bara de som fortfarande är okända vidare",
  async ({ argument }) => {
    const drive = fyraLatar();

    const { slutkod, revisionsrader, sammanstallningar } = await korIngangen({
      skapaDrive: () => drive,
      argument: [...argument, "--hogst=1"],
    });

    expect(slutkod).toBe(0);
    expect(platserna(revisionsrader)).toEqual([
      ["fil-gryning.mp3", "Sorterat/House/Orkester"],
      ["fil-morgon.mp3", "Manuell hantering"],
    ]);
    expect(sammanstallningar).toEqual([
      expect.objectContaining({
        flyttade: 1,
        manuell: [expect.objectContaining({ filId: "fil-morgon.mp3" })],
        vantar: 0,
        kvar: 2,
        utfall: "klar",
      }),
    ]);
  },
);

test("en låt som avgörs sist räknas mot antalet i en begränsad körning", async () => {
  const drive = enhetMed(
    mp3("morgon.mp3", { ...ORKESTER, titel: "Morgon" }),
    mp3("dag.mp3", { ...ORKESTER, titel: "Dag" }),
    signerad("gryning.mp3", ORKESTER),
  );

  const { sammanstallningar } = await korIngangen({
    skapaDrive: () => drive,
    argument: ["--hogst=2"],
  });

  expect(sokvagarna(drive)).toEqual([
    "Osorterat/dag.mp3",
    "Sorterat/House/Orkester/Ture Turbot - Morgon.mp3",
    "Sorterat/House/Orkester/Ture Turbot - Natt.mp3",
  ]);
  expect(sammanstallningar).toEqual([
    expect.objectContaining({ flyttade: 2, manuell: [], kvar: 1, utfall: "klar" }),
  ]);
});

// Körningen är klockan 08:00 och väntetiden är 5 minuter (FR-002a).
test("en signerad låt som ännu väntar skapar ingen genre", async () => {
  const drive = enhetMed(
    signerad("signerad.mp3", ORKESTER, { andrad: new Date("2027-01-10T07:58:00Z") }),
    mp3("osignerad.mp3", { ...ORKESTER, titel: "Kväll" }),
  );

  const { sammanstallningar } = await korMotMinnet(drive);

  expect(sokvagarna(drive)).toEqual(["Manuell hantering/osignerad.mp3", "Osorterat/signerad.mp3"]);
  expect(drive.skapadeGenrer()).toEqual([]);
  expect(sammanstallningar).toEqual([expect.objectContaining({ flyttade: 0, vantar: 1, kvar: 0 })]);
});
