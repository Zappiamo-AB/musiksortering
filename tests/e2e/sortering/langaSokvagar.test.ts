// Sökvägens längd genom ingången, med en Drive i minnet, påhittade ljudfiler och konfigurationen i
// config/sortering/ (T197, FR-008b och FR-014 i specs/002-sortering/spec.md).
import { expect, test } from "vitest";

import { beviset, enhetMed, mp3, sokvagarna } from "../../hjalp/acceptans.ts";
import { sparaBevis } from "../../hjalp/bevis.ts";
import { korMotMinnet } from "../../hjalp/jobbkorning.ts";

const TURE = { genre: "House", artist: "Ture Turbot" };

test.each([
  {
    fall: "på 140 tecken har artisten kvar i filnamnet",
    bevis: "sokvag_140_tecken",
    taggar: { ...TURE, titel: "a".repeat(95) },
    mapp: "Sorterat/House/Ture Turbot",
    namn: `Ture Turbot - ${"a".repeat(95)}.mp3`,
  },
  {
    fall: "på 141 tecken får ett filnamn utan artisten",
    bevis: "sokvag_utan_artist",
    taggar: { ...TURE, titel: "a".repeat(96) },
    mapp: "Sorterat/House/Ture Turbot",
    namn: `${"a".repeat(96)}.mp3`,
  },
  {
    fall: "som är för lång också utan artisten får en kortad titel",
    bevis: "sokvag_kortad_titel",
    taggar: { ...TURE, genre: "Övriga genrer/Punk", titel: "a".repeat(97) },
    mapp: "Sorterat/Övriga genrer/Punk/Ture Turbot",
    namn: `${"a".repeat(96)}.mp3`,
  },
])("en sökväg $fall, och taggarna ändras inte", async ({ bevis, taggar, mapp, namn }) => {
  const drive = enhetMed(mp3("lang.mp3", taggar));
  const [fore] = drive.filerna();

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([{ sokvag: `${mapp}/${namn}`, md5: fore?.md5 }]);
  expect(korningen.revisionsrader).toEqual(
    ["paborjad", "klar"].map(
      (status) =>
        expect.objectContaining({
          handelse: "flytt",
          status,
          namnEfter: namn,
          mappEfter: mapp,
          taggar,
        }) as unknown,
    ),
  );
  await sparaBevis(bevis, beviset(korningen));
});

test("en låt vars titel inte ryms i sökvägen går till Manuell hantering", async () => {
  const drive = enhetMed(mp3("lang.mp3", { ...TURE, artist: "a".repeat(120), titel: "Natt" }));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/lang.mp3"]);
  expect(korningen.revisionsrader).toContainEqual(
    expect.objectContaining({
      handelse: "manuell",
      status: "klar",
      skal: { typ: "saknas", text: "titel saknades" },
    }),
  );
  await sparaBevis("sokvag_utan_plats_for_titeln", beviset(korningen));
});

test("av två låtar som får samma plats efter kortningen går den senare till Manuell hantering", async () => {
  const lika = "a".repeat(109);
  const drive = enhetMed(
    mp3("dag.mp3", { ...TURE, titel: `${lika} dag` }),
    mp3(
      "kvall.mp3",
      { ...TURE, titel: `${lika} kväll` },
      { skapad: new Date("2027-01-09T13:00:00Z") },
    ),
  );
  const platsen = `House/Ture Turbot/${lika}.mp3`;

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/kvall.mp3", `Sorterat/${platsen}`]);
  expect(korningen.revisionsrader).toContainEqual(
    expect.objectContaining({
      handelse: "manuell",
      status: "klar",
      filId: "fil-kvall.mp3",
      skal: { typ: "krock", text: `krock med ${platsen}` },
    }),
  );
  await sparaBevis("sokvag_krock", beviset(korningen));
});
