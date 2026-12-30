// Genremapparna i Osorterat genom ingången, med en Drive i minnet, påhittade ljudfiler och
// konfigurationen i config/sortering/ (T199, US2 och FR-013a i specs/002-sortering/spec.md).
import { expect, test } from "vitest";

import { beviset, enhetMed, mp3, sokvagarna } from "../../hjalp/acceptans.ts";
import { sparaBevis } from "../../hjalp/bevis.ts";
import { mappId, type DriveIMinnet, type NyFil } from "../../hjalp/driveIMinnet.ts";
import { korMotMinnet } from "../../hjalp/jobbkorning.ts";

const NATT = { genre: "Pop", artist: "Ture Turbot", titel: "Natt" };

/** En delad enhet med filerna och mappen `Osorterat/Rock/`, med id:t `rock`. */
const enhetMedRock = (...filerna: readonly NyFil[]): DriveIMinnet =>
  enhetMed(...filerna).laggMapp("rock", "Rock", mappId("Osorterat"));

/** Raderna för en flytt, före och efter den. */
const flyttrader = (falten: object): unknown[] =>
  ["paborjad", "klar"].map(
    (status) => expect.objectContaining({ handelse: "flytt", status, ...falten }) as unknown,
  );

// scenario: 002 us2_s6
test("us2_s6: en låt i genremappen Rock hamnar i Rock med oförändrad genretagg, och mappen ligger kvar", async () => {
  const drive = enhetMedRock(mp3("natt.mp3", NATT, { foralder: "rock" }));
  const [fore] = drive.filerna();

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([
    { sokvag: "Sorterat/Rock/Ture Turbot/Ture Turbot - Natt.mp3", md5: fore?.md5 },
  ]);
  expect(drive.mapparna()).toContain("Osorterat/Rock");
  expect(korningen.revisionsrader).toEqual(
    flyttrader({
      mappFore: "Osorterat/Rock",
      mappEfter: "Sorterat/Rock/Ture Turbot",
      taggar: NATT,
    }),
  );
  await sparaBevis("us2_s6", beviset(korningen));
});

// scenario: 002 us2_s7
test("us2_s7: en låt utan genretagg i genremappen Rock hamnar i Rock", async () => {
  const taggar = { artist: "Ture Turbot", titel: "Kväll" };
  const drive = enhetMedRock(mp3("kvall.mp3", taggar, { foralder: "rock" }));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Sorterat/Rock/Ture Turbot/Ture Turbot - Kväll.mp3"]);
  expect(korningen.revisionsrader).toEqual(
    flyttrader({ mappFore: "Osorterat/Rock", taggar: { ...taggar, genre: null } }),
  );
  await sparaBevis("us2_s7", beviset(korningen));
});

// Drive tillåter / i ett mappnamn, så de två mapparna får samma sökväg när namnen slås ihop.
test("Punk i mappen Övriga genrer är en genremapp, men inte en enda mapp med / i namnet", async () => {
  const drive = enhetMed(
    mp3("natt.mp3", NATT, { foralder: "punk" }),
    mp3("dag.mp3", { ...NATT, titel: "Dag" }, { foralder: "snedstreck" }),
  )
    .laggMapp("ovriga", "Övriga genrer", mappId("Osorterat"))
    .laggMapp("punk", "Punk", "ovriga")
    .laggMapp("snedstreck", "Övriga genrer/Punk", mappId("Osorterat"));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([
    "Sorterat/Pop/Ture Turbot/Ture Turbot - Dag.mp3",
    "Sorterat/Övriga genrer/Punk/Ture Turbot/Ture Turbot - Natt.mp3",
  ]);
  await sparaBevis("genremapp_i_tva_nivaer", beviset(korningen));
});

test("en sorterad låt som läggs tillbaka i genremappen Rock sorteras om till Rock", async () => {
  const drive = enhetMedRock(mp3("natt.mp3", NATT));

  const forsta = await korMotMinnet(drive);
  const efterForsta = sokvagarna(drive);
  drive.andra("fil-natt.mp3", { foralder: "rock" });
  const andra = await korMotMinnet(drive);

  expect([forsta.slutkod, andra.slutkod]).toEqual([0, 0]);
  expect(efterForsta).toEqual(["Sorterat/Pop/Ture Turbot/Ture Turbot - Natt.mp3"]);
  expect(sokvagarna(drive)).toEqual(["Sorterat/Rock/Ture Turbot/Ture Turbot - Natt.mp3"]);
  expect(andra.revisionsrader).toEqual(
    flyttrader({ mappFore: "Osorterat/Rock", mappEfter: "Sorterat/Rock/Ture Turbot" }),
  );
  await sparaBevis("genremapp_omsortering", beviset(forsta, andra));
});
