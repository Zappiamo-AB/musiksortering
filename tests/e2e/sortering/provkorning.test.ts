// Provkörningen genom ingången, med en Drive i minnet, påhittade ljudfiler och konfigurationen i
// config/sortering/ (T079, specs/002-sortering/contracts/jobbet.md).
import { expect, test } from "vitest";

import { korJobbet } from "../../../src/ingangar/jobb.ts";
import { sparaBevis } from "../../hjalp/bevis.ts";
import {
  driftpost,
  posterna,
  revisionspost,
  sammanstallningspost,
} from "../../hjalp/driftposter.ts";
import { DriveIMinnet, ENHETEN, mappId } from "../../hjalp/driveIMinnet.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import { NU } from "../../hjalp/sortering.ts";

const PROVKORNINGEN = { korning: "sortering-abc12", prov: true };
const TAGGARNA = { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" };

/** Två filer i Osorterat: en som går att sortera och en med en genre utanför listan. */
const tvaFiler = (): DriveIMinnet =>
  new DriveIMinnet()
    .medMapparna()
    .laggFil({
      id: "fil-natt",
      namn: "natt.mp3",
      foralder: mappId("Osorterat"),
      innehall: ljudfil("mp3", { egen: TAGGARNA }),
      skapad: new Date("2027-01-09T12:00:00Z"),
    })
    .laggFil({
      id: "fil-kvall",
      namn: "kväll.flac",
      foralder: mappId("Osorterat"),
      innehall: ljudfil("flac", { egen: { ...TAGGARNA, genre: "Polka" } }),
      skapad: new Date("2027-01-09T13:00:00Z"),
    });

/** Kör jobbet mot en Drive i minnet och svarar med slutkoden, posterna och enheterna som lästes. */
const korMot = async (
  drive: DriveIMinnet,
  argument: readonly string[],
  miljon: Readonly<Record<string, string>> = {},
) => {
  const skrivet: string[] = [];
  const enheter: string[] = [];
  const slutkod = await korJobbet({
    argument,
    miljo: { DELAD_ENHET: ENHETEN, CLOUD_RUN_EXECUTION: PROVKORNINGEN.korning, ...miljon },
    klocka: { nu: () => NU },
    skriv: (text) => {
      skrivet.push(text);
    },
    skapaDrive: (enhet) => {
      enheter.push(enhet);
      return drive;
    },
  });
  return { slutkod, enheter, posterna: posterna(skrivet.join("")) };
};

const medLoggen = (alla: readonly unknown[], logg: string): unknown[] =>
  alla.filter((post) => (post as { readonly logg: string }).logg === logg);

/** Metoderna som anropades i Drive, utan fil-id. */
const metoderna = ({ anropen }: DriveIMinnet): Set<string> =>
  new Set(anropen.map((anropet) => anropet.replace(/ .*$/, "")));

// scenario: 002 us4_s1
test("us4_s1: en provkörning visar var varje fil skulle hamna och ändrar inget i Drive", async () => {
  const drive = tvaFiler();
  const fore = drive.ogonblicksbild();

  const korningen = await korMot(drive, ["--prov"]);

  expect(korningen).toEqual({
    slutkod: 0,
    enheter: [ENHETEN],
    posterna: [
      driftpost(PROVKORNINGEN, { handelse: "start" }),
      revisionspost(PROVKORNINGEN, {
        handelse: "flytt",
        status: "paborjad",
        filId: "fil-natt",
        namnFore: "natt.mp3",
        namnEfter: "Ture Turbot - Natt i Linköping.mp3",
        mappFore: "Osorterat",
        mappEfter: "Sorterat/House/Ture Turbot",
        taggar: TAGGARNA,
      }),
      expect.objectContaining({
        logg: "revision",
        prov: true,
        handelse: "manuell",
        status: "paborjad",
        filId: "fil-kvall",
        namnFore: "kväll.flac",
        namnEfter: "kväll.flac",
        mappFore: "Osorterat",
        mappEfter: "Manuell hantering",
        skal: { typ: "okand-genre", text: "okänd genre: Polka" },
      }),
      sammanstallningspost(PROVKORNINGEN, {
        flyttade: 1,
        manuell: [
          {
            filId: "fil-kvall",
            namn: "kväll.flac",
            skal: { typ: "okand-genre", text: "okänd genre: Polka" },
          },
        ],
        vantar: 0,
        kvar: 0,
        utfall: "klar",
      }),
      driftpost(PROVKORNINGEN, { handelse: "slut", slutkod: 0 }),
    ],
  });
  expect(metoderna(drive)).toEqual(new Set(["lista", "lasIntervall"]));
  expect(drive.ogonblicksbild()).toEqual(fore);

  await sparaBevis("us4_s1", {
    sammanstallning: medLoggen(korningen.posterna, "sammanstallning"),
    revisionsrader: medLoggen(korningen.posterna, "revision"),
  });
});

// Gäller tills sorteringen är byggd (PR D2), och tas bort tillsammans med testet i T060. Körningen
// är tillåten, så att det inte är spärren (sparren.test.ts) som stoppar den.
test("utan --prov rör jobbet inte Drive, också när den delade enheten är angiven", async () => {
  const drive = tvaFiler();

  const { slutkod, enheter, posterna: skrivna } = await korMot(drive, [], { SORTERING: "pa" });

  expect({ slutkod, enheter, anropen: drive.anropen }).toEqual({
    slutkod: 0,
    enheter: [],
    anropen: [],
  });
  expect(medLoggen(skrivna, "drift")).toEqual(skrivna);
});
