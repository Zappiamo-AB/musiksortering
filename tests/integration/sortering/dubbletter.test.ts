// Dubbletterna och turordningen mellan låtarna: en dubblett avgörs direkt och väntar inte på nya
// genrer (T105, FR-003a och R26 punkt 7 i specs/002-sortering).
import { expect, test } from "vitest";

import { enhetMed, mp3, signerad } from "../../hjalp/acceptans.ts";
import { mappId, type DriveIMinnet, type NyFil } from "../../hjalp/driveIMinnet.ts";
import { korIngangen } from "../../hjalp/jobbkorning.ts";
import { platserna } from "../../hjalp/nyaGenrer.ts";

const LATEN = { genre: "Pop", artist: "Ture Turbot", titel: "Natt" };
const ORKESTER = { ...LATEN, genre: "1 HOUSE ORKESTER", titel: "Dag" };

const skapadKlockan = (timme: string) => ({ skapad: new Date(`2027-01-09T${timme}:00:00Z`) });

const KORNINGARNA = [
  { korningen: "körning", argument: [] },
  { korningen: "provkörning", argument: ["--prov"] },
];

/** En enhet med mapparna Osorterat/Skivor, som inte är en genre, och Sorterat/Pop. */
const enheten = (...filerna: readonly NyFil[]): DriveIMinnet =>
  enhetMed(...filerna)
    .laggMapp("skivor", "Skivor", mappId("Osorterat"))
    .laggMapp("pop", "Pop", mappId("Sorterat"));

const kor = async (drive: DriveIMinnet, argument: readonly string[]) => {
  const { slutkod, revisionsrader } = await korIngangen({ skapaDrive: () => drive, argument });
  expect(slutkod).toBe(0);
  return platserna(revisionsrader);
};

const SKULLE_VANTA = [
  { fall: "i en mapp som inte är en känd genre", taggar: LATEN, foralder: "skivor" },
  {
    fall: "med en okänd genre",
    taggar: { ...LATEN, genre: "Polka" },
    foralder: mappId("Osorterat"),
  },
];

test.each(KORNINGARNA.flatMap((en) => SKULLE_VANTA.map((fall) => ({ ...en, ...fall }))))(
  "en dubblett $fall avgörs direkt och väntar inte på nya genrer i en $korningen",
  async ({ argument, taggar, foralder }) => {
    const drive = enheten(
      mp3("sorterad.mp3", taggar, { foralder: "pop" }),
      mp3("dubblett.mp3", taggar, { foralder, ...skapadKlockan("08") }),
      signerad("signerad.mp3", ORKESTER, skapadKlockan("09")),
    );

    expect(await kor(drive, argument)).toEqual([
      ["fil-dubblett.mp3", "Dubbletter"],
      ["fil-signerad.mp3", "Sorterat/House/Orkester"],
    ]);
  },
);

test.each(KORNINGARNA)(
  "av två likadana låtar får den äldre, som väntar, platsen och den andra är en dubblett i en $korningen",
  async ({ argument }) => {
    const drive = enheten(
      mp3("vantar.mp3", LATEN, { foralder: "skivor", ...skapadKlockan("08") }),
      mp3("senare.mp3", LATEN, skapadKlockan("09")),
    );

    expect(await kor(drive, argument)).toEqual([
      ["fil-vantar.mp3", "Sorterat/Pop"],
      ["fil-senare.mp3", "Dubbletter"],
    ]);
  },
);
