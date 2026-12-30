// En genre i en undermapp, från konfigurationen till revisionsraden och krocken (T168, FR-003e och
// specs/002-sortering/contracts/konfiguration.md, avsnittet genrer.json).
import { expect, test } from "vitest";

import {
  driveMed,
  korProvkorningen,
  ljudfilen,
  SORTERAT,
  type Portarna,
} from "../../../hjalp/provkorning.ts";
import { INSTALLNINGAR, taggarna } from "../../../hjalp/sortering.ts";

const PLATSENS_NAMN = "Ture Turbot - Natt i Linköping.mp3";

/** Påhittade genrer, där taggen Hambo hamnar i en undermapp. */
const konfiguration: Portarna["konfiguration"] = {
  las: () =>
    Promise.resolve({
      genrer: {
        genrer: ["House", "Övrigt/Polka"],
        regler: [{ tagg: "Hambo", genre: "Övrigt/Polka" }],
      },
      installningar: INSTALLNINGAR,
    }),
};

const taggar = { natt: taggarna({ genrer: ["Hambo"] }) };

test("en fil med en genre i en undermapp får en rad med hela sökvägen och filens egen tagg", async () => {
  const drive = driveMed(ljudfilen("natt"));

  const { rader } = await korProvkorningen({ drive, taggar, konfiguration });

  expect(rader).toEqual([
    {
      handelse: "flytt",
      status: "paborjad",
      filId: "natt",
      namnFore: "natt.mp3",
      namnEfter: PLATSENS_NAMN,
      mappFore: "Osorterat",
      mappEfter: "Sorterat/Övrigt/Polka/Ture Turbot",
      taggar: { genre: "Hambo", artist: "Ture Turbot", titel: "Natt i Linköping" },
    },
  ]);
});

test.each(["NFC", "NFD"])(
  "en fil som redan ligger i genrens undermapp ger en krock, med mappen i %s",
  async (kodningen) => {
    const drive = driveMed(
      ljudfilen("sorterad", { namn: PLATSENS_NAMN, foralder: "artisten" }),
      ljudfilen("natt"),
    )
      .laggMapp("yttre", "Övrigt".normalize(kodningen), SORTERAT)
      .laggMapp("genren", "Polka", "yttre")
      .laggMapp("artisten", "Ture Turbot", "genren");

    const { rader } = await korProvkorningen({ drive, taggar, konfiguration });

    expect(rader).toEqual([
      expect.objectContaining({
        handelse: "manuell",
        filId: "natt",
        skal: { typ: "krock", text: `krock med Övrigt/Polka/Ture Turbot/${PLATSENS_NAMN}` },
      }),
    ]);
  },
);
