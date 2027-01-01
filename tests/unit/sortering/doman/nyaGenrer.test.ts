// Genren ur genretaggen, igenkänningen av en skapad genre och jämförelsen av särskrivna ord (T218,
// FR-016a och R26 punkt 4, 6 och 10 i specs/002-sortering). Facit delas med genreredigeraren.
import { expect, test } from "vitest";

import {
  genrenUrTaggen,
  genreMedSammaNamn,
  skapadGenreFor,
} from "../../../../src/sortering/doman/genre.ts";
import { GENREFACIT } from "../../../hjalp/genrefacit.ts";

test.each(GENREFACIT.genrer)("genretaggen '$genretagg' ger $genre", ({ genretagg, genre }) => {
  expect(genrenUrTaggen(genretagg)).toEqual(genre === null ? null : { namn: genre });
});

test.each([
  { fall: "samma tagg", genretagg: "1 HOUSE ORKESTER", skapad: "House/Orkester" },
  { fall: "ett annat skiftläge", genretagg: "1 house orkester", skapad: "House/Orkester" },
  { fall: "en annan siffra", genretagg: "2 HOUSE ORKESTER", skapad: "House/Orkester" },
  { fall: "yttre blanksteg", genretagg: " 1 HOUSE ORKESTER ", skapad: "House/Orkester" },
  { fall: "flera blanksteg i rad", genretagg: "1 HOUSE HIP  HOP", skapad: "House/Hip hop" },
  { fall: "exakt genrens namn", genretagg: "House/Orkester", skapad: "House/Orkester" },
  { fall: "en genre utan undermapp", genretagg: "4 LOUNGE", skapad: "Lounge" },
  { fall: "mappens eget skrivsätt", genretagg: "1 HOUSE ORKESTER", skapad: "HOUSE/orkester" },
])("en skapad genre känns igen på $fall", ({ genretagg, skapad }) => {
  expect(skapadGenreFor(genretagg, ["Pop", skapad])).toEqual({ namn: skapad });
});

test("en skapad genre känns igen oavsett hur tecknen är kodade i Unicode", () => {
  const genren = "Lounge/Kväll".normalize("NFC");

  expect(skapadGenreFor("4 LOUNGE KVÄLL".normalize("NFD"), [genren.normalize("NFD")])).toEqual({
    namn: genren,
  });
});

test.each([
  { fall: "en annan genre", genretagg: "1 HOUSE ORKESTRER", skapad: "House/Orkester" },
  { fall: "den yttre mappen", genretagg: "1 HOUSE", skapad: "House/Orkester" },
  { fall: "en tagg utan siffra", genretagg: "HOUSE ORKESTER", skapad: "House/Orkester" },
  { fall: "ett särskrivet namn", genretagg: "1 HOUSE HIP HOP", skapad: "House/Hip-hop" },
])("$fall är inte den skapade genren", ({ genretagg, skapad }) => {
  expect(skapadGenreFor(genretagg, [skapad])).toBeNull();
});

test("av två skapade genrer med samma namn gäller den som står först", () => {
  const skapade = ["House/ORKESTER", "House/Orkester"];

  expect(skapadGenreFor("1 HOUSE ORKESTER", skapade)).toEqual({ namn: "House/ORKESTER" });
});

test.each([
  { fall: "ett mellanslag mot ett bindestreck", namn: "Radio/Hip hop", finns: "Radio/Hip-hop" },
  { fall: "ett bindestreck mot ett mellanslag", namn: "Radio/Hip-hop", finns: "Radio/Hip hop" },
  { fall: "ett annat skiftläge", namn: "Radio/Hip-hop", finns: "RADIO/Hip-Hop" },
  { fall: "ett bindestreck i den yttre mappen", namn: "Hip-hop", finns: "Hip hop" },
])("jämförelsen räknar inte $fall", ({ namn, finns }) => {
  expect(genreMedSammaNamn({ namn }, ["Pop", finns])).toEqual({ namn: finns });
});

test.each([
  { fall: "ihopskrivet", namn: "Radio/Hip hop", finns: "Radio/Hiphop" },
  { fall: "i två mappar", namn: "Hip/Hop", finns: "Hip-hop" },
  { fall: "i en annan yttre mapp", namn: "Radio/Hip hop", finns: "Dance/Hip-hop" },
])("ett namn som är skrivet $fall är en annan genre", ({ namn, finns }) => {
  expect(genreMedSammaNamn({ namn }, [finns])).toBeNull();
});

test("av två genrer med samma namn i jämförelsen gäller den första, så att genrelistan går före", () => {
  const genrer = ["Radio/Hip-hop nu", "Radio/Hip hop-nu"];

  expect(genreMedSammaNamn({ namn: "Radio/Hip hop nu" }, genrer)).toEqual({
    namn: "Radio/Hip-hop nu",
  });
});
