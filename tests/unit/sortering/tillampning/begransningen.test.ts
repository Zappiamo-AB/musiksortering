// Antalet i en begränsad körning och provkörning, i tillämpningen (T194, FR-022a och R15 punkt 11 i
// specs/002-sortering). Scenarierna genom ingången prövas i tests/e2e/sortering/.
import { expect, test } from "vitest";

import { korSorteringen } from "../../../hjalp/korning.ts";
import { driveMed, korProvkorningen, ljudfilen } from "../../../hjalp/provkorning.ts";
import { taggarna } from "../../../hjalp/sortering.ts";
import { StyrdLasare, tillsDetArLugnt } from "../../../hjalp/styrdLasare.ts";

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

/** Fyra filer, skapade i ordningen b, abc, c, a. Efter MD5 av id:t är de a, c, abc, b. */
const fyraFiler = () =>
  driveMed(
    ljudfilen("b", skapadKlockan("08")),
    ljudfilen("abc", skapadKlockan("09")),
    ljudfilen("c", skapadKlockan("10")),
    ljudfilen("a", skapadKlockan("11")),
  );

/** Egna titlar, så att filerna får var sin plats. */
const TAGGAR = Object.fromEntries(
  ["a", "abc", "b", "c"].map((id) => [id, taggarna({ titel: id })]),
);

const KORNINGARNA = [
  { korningen: "körning", kor: korSorteringen },
  { korningen: "provkörning", kor: korProvkorningen },
];

const ANTALEN = [
  { gransen: "högst 1", hogst: 1, behandlade: ["a"], kvar: 3 },
  { gransen: "högst 3", hogst: 3, behandlade: ["a", "c", "abc"], kvar: 1 },
  { gransen: "högst 4", hogst: 4, behandlade: ["a", "c", "abc", "b"], kvar: 0 },
  { gransen: "högst 5", hogst: 5, behandlade: ["a", "c", "abc", "b"], kvar: 0 },
  { gransen: "alla", hogst: undefined, behandlade: ["b", "abc", "c", "a"], kvar: 0 },
];

/** Id för filerna med en rad paborjad, i ordning. */
const paborjade = (rader: readonly { readonly status: string; readonly filId: string }[]) =>
  rader.filter(({ status }) => status === "paborjad").map(({ filId }) => filId);

test.each(KORNINGARNA.flatMap((en) => ANTALEN.map((antalet) => ({ ...en, ...antalet }))))(
  "en $korningen som ska ta $gransen av fyra låtar tar $behandlade och lämnar $kvar",
  async ({ kor, hogst, behandlade, kvar }) => {
    const { slutkod, rader, sammanstallningar } = await kor({
      drive: fyraFiler(),
      taggar: TAGGAR,
      hogst,
    });

    expect(slutkod).toBe(0);
    expect(paborjade(rader)).toEqual(behandlade);
    expect(sammanstallningar).toEqual([
      { flyttade: behandlade.length, manuell: [], dubbletter: [], vantar: 0, kvar, utfall: "klar" },
    ]);
  },
);

test.each(KORNINGARNA)(
  "en fil till Manuell hantering räknas inte mot antalet i en $korningen",
  async ({ kor }) => {
    const { rader, sammanstallningar } = await kor({
      drive: fyraFiler(),
      taggar: { ...TAGGAR, a: null },
      hogst: 1,
    });

    expect(paborjade(rader)).toEqual(["a", "c"]);
    expect(sammanstallningar).toEqual([
      expect.objectContaining({
        flyttade: 1,
        manuell: [expect.objectContaining({ filId: "a" })],
        kvar: 2,
      }),
    ]);
  },
);

test.each(KORNINGARNA)(
  "när antalet är nått avbryts läsningarna i förväg, och en $korningen väntar inte på dem",
  async ({ kor }) => {
    const lasaren = new StyrdLasare();
    const korningen = kor({ drive: fyraFiler(), tagglasare: lasaren, hogst: 1 });
    await tillsDetArLugnt();

    await lasaren.klar("a");
    const { slutkod } = await korningen;

    expect(slutkod).toBe(0);
    expect(lasaren.paborjade).toEqual(["a", "c", "abc", "b"]);
    expect(["c", "abc", "b"].map((id) => lasaren.avbruten(id))).toEqual([true, true, true]);
  },
);
