// Sorteringen genom ingången, med en Drive i minnet, påhittade ljudfiler och en egen
// genrelista (T078, T106, T134, T201 och T220, US1 och US2 i specs/002-sortering/spec.md). Avbrotten prövas i
// avbrott.test.ts.
import { expect, test } from "vitest";

import {
  beviset,
  enhetMed,
  mp3,
  natten,
  signerad,
  sokvagarna,
  TAGGARNA,
} from "../../hjalp/acceptans.ts";
import { sparaBevis } from "../../hjalp/bevis.ts";
import { revisionspost, sammanstallningspost } from "../../hjalp/driftposter.ts";
import { mappId } from "../../hjalp/driveIMinnet.ts";
import { signaturen } from "../../hjalp/genrefacit.ts";
import { korIngangen, korMotMinnet } from "../../hjalp/jobbkorning.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import { mapparnaISorterat } from "../../hjalp/nyaGenrer.ts";

const KORNINGEN = { korning: "sortering-abc12", prov: false };
const PLATSEN = "Sorterat/House/Ture Turbot - Natt i Linköping.mp3";

/** Samma taggar som natt.mp3 men annat innehåll. */
const ANNAN_INSPELNING = ljudfil("mp3", { egen: TAGGARNA, ljudbyte: 8_000 });

/** Raderna för en fil till Manuell hantering med samma namn, före och efter flytten. */
const manuellaRader = (namn: string, skal: object): unknown[] =>
  ["paborjad", "klar"].map(
    (status) =>
      expect.objectContaining({
        logg: "revision",
        handelse: "manuell",
        status,
        filId: `fil-${namn}`,
        namnFore: namn,
        namnEfter: namn,
        mappFore: "Osorterat",
        mappEfter: "Manuell hantering",
        skal,
      }) as unknown,
  );

// scenario: 002 us1_s1
test("us1_s1: en ny fil hamnar under sin genre och finns inte kvar i Osorterat", async () => {
  const drive = enhetMed(natten());
  const [fore] = drive.filerna();

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([{ sokvag: PLATSEN, md5: fore?.md5 }]);
  expect(korningen.sammanstallningar).toEqual([
    sammanstallningspost(KORNINGEN, {
      flyttade: 1,
      manuell: [],
      dubbletter: [],
      vantar: 0,
      kvar: 0,
      utfall: "klar",
    }),
  ]);
  await sparaBevis("us1_s1", beviset(korningen));
});

// scenario: 002 us1_s2
test("us1_s2: revisionsloggen har flytten med id, namnen, mapparna och taggarna", async () => {
  const korningen = await korMotMinnet(enhetMed(natten()));

  const falten = {
    handelse: "flytt",
    filId: "fil-natt.mp3",
    namnFore: "natt.mp3",
    namnEfter: "Ture Turbot - Natt i Linköping.mp3",
    mappFore: "Osorterat",
    mappEfter: "Sorterat/House",
    taggar: TAGGARNA,
  };
  expect(korningen.revisionsrader).toEqual([
    revisionspost(KORNINGEN, { ...falten, status: "paborjad" }),
    revisionspost(KORNINGEN, { ...falten, status: "klar" }),
  ]);
  await sparaBevis("us1_s2", beviset(korningen));
});

// scenario: 002 us1_s3
test("us1_s3: en okänd genre går till Manuell hantering, och genren matchas utan skiftläge och blanksteg", async () => {
  const drive = enhetMed(
    mp3("polka.mp3", { ...TAGGARNA, genre: "Polka" }),
    mp3("house.mp3", { ...TAGGARNA, genre: "house " }),
  );
  const md5 = new Map(drive.filerna().map((filen) => [filen.sokvag, filen.md5]));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([
    { sokvag: "Manuell hantering/polka.mp3", md5: md5.get("Osorterat/polka.mp3") },
    { sokvag: PLATSEN, md5: md5.get("Osorterat/house.mp3") },
  ]);
  expect(korningen.revisionsrader).toEqual(
    expect.arrayContaining(
      manuellaRader("polka.mp3", { typ: "okand-genre", text: "okänd genre: Polka" }),
    ),
  );
  await sparaBevis("us1_s3", beviset(korningen));
});

// scenario: 002 us1_s4
test("us1_s4: en fil utan genretagg går orörd till Manuell hantering med samma namn", async () => {
  const { artist, titel } = TAGGARNA;
  const drive = enhetMed(mp3("okand.mp3", { artist, titel }));
  const [fore] = drive.filerna();

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([{ sokvag: "Manuell hantering/okand.mp3", md5: fore?.md5 }]);
  expect(korningen.revisionsrader).toEqual(
    manuellaRader("okand.mp3", { typ: "saknas", text: "genre saknades" }),
  );
  await sparaBevis("us1_s4", beviset(korningen));
});

// scenario: 002 us1_s6
test("us1_s6: en ny fil vars plats är upptagen går till Manuell hantering, och ingen skrivs över", async () => {
  const drive = enhetMed(
    natten(),
    mp3("sorterad", TAGGARNA, {
      namn: "Ture Turbot - Natt i Linköping.mp3",
      foralder: "genren",
      innehall: ANNAN_INSPELNING,
    }),
  ).laggMapp("genren", "House", mappId("Sorterat"));
  const md5 = new Map(drive.filerna().map((filen) => [filen.sokvag, filen.md5]));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([
    { sokvag: "Manuell hantering/natt.mp3", md5: md5.get("Osorterat/natt.mp3") },
    { sokvag: PLATSEN, md5: md5.get(PLATSEN) },
  ]);
  await sparaBevis("us1_s6", beviset(korningen));
});

// scenario: 002 us1_s7
test("us1_s7: en fil som ändrades för 2 minuter sedan väntar tills den har legat orörd i 5 minuter", async () => {
  const drive = enhetMed(mp3("ny.mp3", TAGGARNA, { andrad: new Date("2027-01-10T07:58:00Z") }));

  const forsta = await korMotMinnet(drive, new Date("2027-01-10T08:00:00Z"));
  const efterForsta = sokvagarna(drive);
  const andra = await korMotMinnet(drive, new Date("2027-01-10T08:03:00Z"));

  expect([forsta.slutkod, andra.slutkod]).toEqual([0, 0]);
  expect(efterForsta).toEqual(["Osorterat/ny.mp3"]);
  expect(forsta.revisionsrader).toEqual([]);
  expect(forsta.sammanstallningar).toEqual([expect.objectContaining({ flyttade: 0, vantar: 1 })]);
  expect(sokvagarna(drive)).toEqual([PLATSEN]);
  await sparaBevis("us1_s7", beviset(forsta, andra));
});

// scenario: 002 us1_s8
test("us1_s8: en fil med samma innehåll som en i Sorterat går till Dubbletter, och loggen anger vilken", async () => {
  const drive = enhetMed(
    mp3("natt (1).mp3", TAGGARNA),
    mp3("sorterad", TAGGARNA, {
      namn: "Ture Turbot - Natt i Linköping.mp3",
      foralder: "genren",
    }),
  ).laggMapp("genren", "House", mappId("Sorterat"));
  const [fore] = drive.filerna();
  const iSorterat = () => drive.ogonblicksbild().find(({ id }) => id === "fil-sorterad");
  const sorteradFore = iSorterat();

  const korningen = await korMotMinnet(drive);

  const dubblettAv = { filId: "fil-sorterad", sokvag: PLATSEN };
  const falten = {
    handelse: "dubblett",
    filId: "fil-natt (1).mp3",
    namnFore: "natt (1).mp3",
    namnEfter: "natt (1).mp3",
    mappFore: "Osorterat",
    mappEfter: "Dubbletter",
    taggar: TAGGARNA,
    skal: { typ: "dubblett", text: "dubblett av House/Ture Turbot - Natt i Linköping.mp3" },
    dubblettAv,
  };
  expect(korningen.slutkod).toBe(0);
  expect(drive.filerna()).toEqual([
    { sokvag: "Dubbletter/natt (1).mp3", md5: fore?.md5 },
    { sokvag: PLATSEN, md5: fore?.md5 },
  ]);
  expect(iSorterat()).toEqual(sorteradFore);
  expect(korningen.revisionsrader).toEqual([
    revisionspost(KORNINGEN, { ...falten, status: "paborjad" }),
    revisionspost(KORNINGEN, { ...falten, status: "klar" }),
  ]);
  expect(korningen.sammanstallningar).toEqual([
    sammanstallningspost(KORNINGEN, {
      flyttade: 0,
      manuell: [],
      dubbletter: [{ filId: "fil-natt (1).mp3", namn: "natt (1).mp3", dubblettAv }],
      vantar: 0,
      kvar: 0,
      utfall: "klar",
    }),
  ]);
  await sparaBevis("us1_s8", beviset(korningen));
});

// scenario: 002 us1_s10
test("us1_s10: en bild går till Manuell hantering med skälet inte ett ljudformat", async () => {
  const drive = enhetMed(mp3("omslag.jpg", {}, { innehall: Buffer.from("påhittad bild") }));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/omslag.jpg"]);
  expect(korningen.revisionsrader).toEqual(
    manuellaRader("omslag.jpg", { typ: "inte-ljud", text: "inte ett ljudformat" }),
  );
  await sparaBevis("us1_s10", beviset(korningen));
});

// scenario: 002 us1_s11
test("us1_s11: två körningar utan nya filer flyttar inget och ger inga nya flyttrader", async () => {
  const drive = enhetMed(natten());
  await korMotMinnet(drive);
  const fore = drive.ogonblicksbild();

  const korningarna = [await korMotMinnet(drive), await korMotMinnet(drive)] as const;

  expect(korningarna.map(({ slutkod }) => slutkod)).toEqual([0, 0]);
  expect(korningarna.flatMap(({ revisionsrader }) => revisionsrader)).toEqual([]);
  expect(sokvagarna(drive)).toEqual([PLATSEN]);
  expect(drive.ogonblicksbild()).toEqual(fore);
  await sparaBevis("us1_s11", beviset(...korningarna));
});

// scenario: 002 us2_s2
test("us2_s2: en låt med medverkande artist hamnar direkt i genremappen med hela artistfältet i namnet", async () => {
  const drive = enhetMed(
    mp3("kvall.mp3", { genre: "House", artist: "Ture Turbot feat. Stig Spigg", titel: "Kväll" }),
  );

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Sorterat/House/Ture Turbot feat. Stig Spigg - Kväll.mp3"]);
  await sparaBevis("us2_s2", beviset(korningen));
});

// scenario: 002 us2_s8
test("us2_s8: en låt i Dance hamnar bredvid undermappen Techno, som har en låt av samma artist", async () => {
  const drive = enhetMed(
    mp3("natt.mp3", { genre: "Dance", artist: "Ture Turbot", titel: "Natt" }),
    mp3("kvall.mp3", { genre: "Dance/Techno", artist: "Ture Turbot", titel: "Kväll" }),
  );

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([
    "Sorterat/Dance/Techno/Ture Turbot - Kväll.mp3",
    "Sorterat/Dance/Ture Turbot - Natt.mp3",
  ]);
  await sparaBevis("us2_s8", beviset(korningen));
});

const ORKESTERNATT = { genre: "1 HOUSE ORKESTER", artist: "Ture Turbot", titel: "Natt" };
const ORKESTERNS_PLATS = "Sorterat/House/Orkester/Ture Turbot - Natt.mp3";

// scenario: 002 us2_s9
test("us2_s9: en signerad låt med en ny genre skapar genremappen, som märks som en skapad genre", async () => {
  const drive = enhetMed(signerad("natt.mp3", ORKESTERNATT));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([ORKESTERNS_PLATS]);
  expect(drive.skapadeGenrer()).toEqual(["Sorterat/House/Orkester"]);
  await sparaBevis("us2_s9", beviset(korningen));
});

// scenario: 002 us2_s10
test("us2_s10: en osignerad låt hamnar i genren som tjänsten har skapat, oavsett skiftläge", async () => {
  const drive = enhetMed(signerad("natt.mp3", ORKESTERNATT));
  const forsta = await korMotMinnet(drive);
  drive.laggFil(
    mp3("kvall.mp3", { genre: "1 house orkester", artist: "Ture Turbot", titel: "Kväll" }),
  );

  const andra = await korMotMinnet(drive);

  expect([forsta.slutkod, andra.slutkod]).toEqual([0, 0]);
  expect(sokvagarna(drive)).toEqual([
    "Sorterat/House/Orkester/Ture Turbot - Kväll.mp3",
    ORKESTERNS_PLATS,
  ]);
  await sparaBevis("us2_s10", beviset(forsta, andra));
});

// scenario: 002 us2_s11
test("us2_s11: en signatur för en annan genretagg skapar ingen genre", async () => {
  const signatur = signaturen("1 HOUSE ORKESTER");
  const drive = enhetMed(mp3("dag.mp3", { ...ORKESTERNATT, genre: "1 HOUSE ORKESTRER", signatur }));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/dag.mp3"]);
  expect(korningen.revisionsrader).toEqual(
    manuellaRader("dag.mp3", { typ: "okand-genre", text: "okänd genre: 1 HOUSE ORKESTRER" }),
  );
  expect(mapparnaISorterat(drive)).toEqual([]);
  await sparaBevis("us2_s11", beviset(korningen));
});

// scenario: 002 us2_s12
test("us2_s12: en mapp som någon har skapat för hand är ingen genre för en osignerad låt", async () => {
  const drive = enhetMed(mp3("dag.mp3", ORKESTERNATT))
    .laggMapp("house", "House", mappId("Sorterat"))
    .laggMapp("orkester", "Orkester", "house");

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/dag.mp3"]);
  expect(korningen.revisionsrader).toEqual(
    manuellaRader("dag.mp3", { typ: "okand-genre", text: "okänd genre: 1 HOUSE ORKESTER" }),
  );
  expect(drive.skapadeGenrer()).toEqual([]);
  await sparaBevis("us2_s12", beviset(korningen));
});

// scenario: 002 us2_s13
test("us2_s13: en provkörning visar platsen och genren som skulle skapas, men skapar ingen mapp", async () => {
  const drive = enhetMed(signerad("natt.mp3", ORKESTERNATT));
  const fore = drive.ogonblicksbild();

  const korningen = await korIngangen({ skapaDrive: () => drive, argument: ["--prov"] });

  expect(korningen.slutkod).toBe(0);
  expect(korningen.revisionsrader).toEqual([
    revisionspost(
      { ...KORNINGEN, prov: true },
      {
        handelse: "flytt",
        status: "paborjad",
        filId: "fil-natt.mp3",
        namnFore: "natt.mp3",
        namnEfter: "Ture Turbot - Natt.mp3",
        mappFore: "Osorterat",
        mappEfter: "Sorterat/House/Orkester",
        taggar: ORKESTERNATT,
        nyGenre: "House/Orkester",
      },
    ),
  ]);
  expect(drive.ogonblicksbild()).toEqual(fore);
  await sparaBevis("us2_s13", beviset(korningen));
});

// scenario: 002 us2_s14
test("us2_s14: en signerad särskriven genre hamnar i genren med bindestreck som redan finns", async () => {
  const drive = enhetMed(signerad("natt.mp3", { ...ORKESTERNATT, genre: "3 RADIO HIP HOP" }));

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual(["Sorterat/Radio/Hip-hop/Ture Turbot - Natt.mp3"]);
  expect(mapparnaISorterat(drive)).toEqual(["Sorterat/Radio", "Sorterat/Radio/Hip-hop"]);
  await sparaBevis("us2_s14", beviset(korningen));
});

test("av två filer med samma taggar får den som skapades först platsen, också efter en omkörning", async () => {
  const drive = enhetMed(
    natten({ id: "senare", namn: "a.mp3", skapad: new Date("2027-01-09T13:00:00Z") }),
    natten({ id: "tidigare", namn: "b.mp3", innehall: ANNAN_INSPELNING }),
  );

  const forsta = await korMotMinnet(drive);
  const efterForsta = drive.ogonblicksbild();
  const omkorningen = await korMotMinnet(drive);

  expect([forsta.slutkod, omkorningen.slutkod]).toEqual([0, 0]);
  expect(sokvagarna(drive)).toEqual(["Manuell hantering/a.mp3", PLATSEN]);
  expect(efterForsta).toContainEqual(
    expect.objectContaining({ id: "tidigare", namn: "Ture Turbot - Natt i Linköping.mp3" }),
  );
  expect(drive.ogonblicksbild()).toEqual(efterForsta);
  expect(omkorningen.revisionsrader).toEqual([]);
  await sparaBevis("samma_taggar_och_omkorning", beviset(forsta, omkorningen));
});

test("av två likadana filer i samma körning sorteras den första, och den andra är en dubblett och ingen krock", async () => {
  const drive = enhetMed(
    natten({ id: "senare", namn: "a.mp3", skapad: new Date("2027-01-09T13:00:00Z") }),
    natten({ id: "tidigare", namn: "b.mp3" }),
  );

  const forsta = await korMotMinnet(drive);
  const efterForsta = drive.ogonblicksbild();
  const omkorningen = await korMotMinnet(drive);

  expect([forsta.slutkod, omkorningen.slutkod]).toEqual([0, 0]);
  expect(sokvagarna(drive)).toEqual(["Dubbletter/a.mp3", PLATSEN]);
  expect(forsta.sammanstallningar).toEqual([
    expect.objectContaining({
      flyttade: 1,
      manuell: [],
      dubbletter: [
        { filId: "senare", namn: "a.mp3", dubblettAv: { filId: "tidigare", sokvag: PLATSEN } },
      ],
    }),
  ]);
  expect(omkorningen.revisionsrader).toEqual([]);
  expect(drive.ogonblicksbild()).toEqual(efterForsta);
  await sparaBevis("likadana_filer_i_samma_korning", beviset(forsta, omkorningen));
});

test("en fil i en undermapp till Osorterat sorteras, och undermappen ligger kvar", async () => {
  const drive = enhetMed(natten({ foralder: "skivor" })).laggMapp(
    "skivor",
    "Skivor",
    mappId("Osorterat"),
  );

  const korningen = await korMotMinnet(drive);

  expect(korningen.slutkod).toBe(0);
  expect(sokvagarna(drive)).toEqual([PLATSEN]);
  expect(drive.mapparna()).toContain("Osorterat/Skivor");
  expect(korningen.revisionsrader).toHaveLength(2);
  expect(korningen.revisionsrader[0]).toMatchObject({ mappFore: "Osorterat/Skivor" });
  await sparaBevis("undermapp_till_osorterat", beviset(korningen));
});
