// Taggadaptern mot påhittade ljudfiler i minnet (T077, T205, T207, FR-007, FR-007a, FR-007b, FR-008a och R17
// punkt 1, 2, 3 och 8 i specs/002-sortering).
import { expect, test } from "vitest";

import { skapaTagglasare } from "../../../src/sortering/adaptrar/taggar.ts";
import { ljudfil, LJUDFORMATEN, type Ljudfilen } from "../../hjalp/ljudfiler.ts";
import type { Taggfalten } from "../../hjalp/taggformat.ts";

const TAGGARNA = { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" };
const OSIGNERAD = { signerad: false };
const LASTA = {
  genrer: ["House"],
  artister: ["Ture Turbot"],
  titel: "Natt i Linköping",
  ...OSIGNERAD,
};
const ANDRA = { genre: "Pop", artist: "Stig Spigg", titel: "Kväll" };
const INGA = { genrer: [], artister: [], titel: null, ...OSIGNERAD };

const FILENS_ID = "pahittat-id";

/** Ett byteintervall med första och sista byten, som i rubriken `Range`. */
type Intervallet = readonly [start: number, slut: number];

interface Lasningen {
  readonly namn: string;
  readonly innehall: Buffer;
  /** Storleken som Drive anger. Utelämnad är den innehållets. */
  readonly storlek?: number;
  /** Numret på läsningen som Drive inte svarar på, räknat från noll. */
  readonly felVid?: number;
}

const DRIVEFELET = new Error("Drive svarade inte");

/** Drive svarar med färre byte när intervallet går förbi filens slut, och adaptern godtar inte det. */
const kontrollera = ([, slut]: Intervallet, storlek: number): void => {
  if (slut >= storlek) {
    throw new Error("intervallet går förbi filens slut");
  }
};

/** Läser taggarna ur filen genom en Drive som bara har filen och bara ger byteintervall. */
const enLasning = ({ namn, innehall, storlek = innehall.length, felVid }: Lasningen) => {
  const intervallen: Intervallet[] = [];
  const lasIntervall = async (id: string, start: number, slut: number): Promise<Uint8Array> => {
    await Promise.resolve();
    expect(id).toBe(FILENS_ID);
    intervallen.push([start, slut]);
    if (intervallen.length - 1 === felVid) {
      throw DRIVEFELET;
    }
    kontrollera([start, slut], innehall.length);
    return new Uint8Array(innehall.subarray(start, slut + 1));
  };
  const lasaren = skapaTagglasare({ lasIntervall });
  const taggarna = lasaren.las({ id: FILENS_ID, namn, storlek });
  return { taggarna, intervallen };
};

const lasTaggarna = (namn: string, innehall: Buffer) => enLasning({ namn, innehall }).taggarna;

test.each(LJUDFORMATEN)(
  "bara genre, artist, titel och om genren är signerad lämnar adaptern ur %s",
  async (format) => {
    const innehall = ljudfil(format, { egen: TAGGARNA });

    expect(await lasTaggarna(`natt.${format}`, innehall)).toEqual(LASTA);
  },
);

// Specen har ingen gräns i byte. En tiondel av filen visar att ljudet inte laddas ned.
test.each(LJUDFORMATEN)("bara en liten del av en stor fil i %s läses", async (format) => {
  const innehall = ljudfil(format, { egen: TAGGARNA, ljudbyte: 20_000_000 });

  const { taggarna, intervallen } = enLasning({ namn: `natt.${format}`, innehall });

  expect(await taggarna).toEqual(LASTA);
  const lasta = intervallen.reduce((summa, [start, slut]) => summa + slut - start + 1, 0);
  expect(lasta).toBeGreaterThan(0);
  expect(lasta).toBeLessThan(innehall.length / 10);
});

const MINSTA_LASNING = 512 * 1024;

test.each(LJUDFORMATEN)(
  "varje läsning av en stor fil i %s är minst 512 KiB eller går till filens slut",
  async (format) => {
    const innehall = ljudfil(format, { egen: TAGGARNA, ljudbyte: 8_000_000 });

    const { taggarna, intervallen } = enLasning({ namn: `natt.${format}`, innehall });
    await taggarna;

    expect(intervallen).not.toEqual([]);
    const forSma = intervallen.filter(
      ([start, slut]) => slut - start + 1 < MINSTA_LASNING && slut !== innehall.length - 1,
    );
    expect(forSma).toEqual([]);
  },
);

/** Antalet anrop till Drive för en MP3 med en omslagsbild av storleken. */
const antalAnrop = async (omslagsbyte: number): Promise<number> => {
  const innehall = ljudfil("mp3", { egen: TAGGARNA, omslagsbyte, ljudbyte: 8_000_000 });
  const { taggarna, intervallen } = enLasning({ namn: "natt.mp3", innehall });
  expect(await taggarna).toEqual(LASTA);
  return intervallen.length;
};

test.each([200_000, 400_000])(
  "en omslagsbild på %i byte ryms i den första läsningen och kostar inget eget anrop",
  async (omslagsbyte) => {
    expect(await antalAnrop(omslagsbyte)).toBe(await antalAnrop(0));
  },
);

test("en stor MP3 med ID3v2 och ett omslag på några hundra kB läses med högst 2 anrop", async () => {
  expect(await antalAnrop(300_000)).toBeLessThanOrEqual(2);
});

test("en stor MP3 med bara ID3v1 ger taggarna", async () => {
  const innehall = ljudfil("mp3", { id3v1: TAGGARNA, ljudbyte: 8_000_000 });

  expect(await lasTaggarna("natt.mp3", innehall)).toEqual(LASTA);
});

// Tolken söker ID3v1 i filens sista byte, och läser minst 512 KiB åt gången.
const STORLEKARNA = [
  { storleken: "under 512 KiB", ljudbyte: 4_000 },
  { storleken: "över 512 KiB", ljudbyte: 1_000_000 },
];

test.each(STORLEKARNA.flatMap((en) => LJUDFORMATEN.map((format) => ({ ...en, format }))))(
  "inget intervall går förbi slutet av en fil $storleken i $format med ID3v1 sist",
  async ({ format, ljudbyte }) => {
    const innehall = ljudfil(format, { egen: TAGGARNA, id3v1: ANDRA, ljudbyte });

    const { taggarna, intervallen } = enLasning({ namn: `natt.${format}`, innehall });

    // Läsningen kastar Drives fel. Vad taggarna blir prövas i testerna runt om.
    await taggarna;
    expect(intervallen).not.toEqual([]);
    expect(intervallen.filter(([, slut]) => slut >= innehall.length)).toEqual([]);
  },
);

test("en läsning förbi filens slut kastar ett fel, så att testerna ovan bevisar något", async () => {
  const innehall = ljudfil("mp3", { egen: TAGGARNA });
  const { taggarna } = enLasning({ namn: "natt.mp3", innehall, storlek: innehall.length + 1 });

  await expect(taggarna).rejects.toThrow("intervallet går förbi filens slut");
});

interface Taggfallet {
  readonly fallet: string;
  readonly format: "mp3" | "flac" | "wav";
  readonly filen: Ljudfilen;
  readonly vantat: unknown;
}

test.each<Taggfallet>([
  {
    fallet: "ID3v2 gäller när ID3v1 säger något annat",
    format: "mp3",
    filen: { egen: TAGGARNA, id3v1: ANDRA },
    vantat: LASTA,
  },
  {
    fallet: "ID3v2 gäller också när dess genre är tom och ID3v1 har en",
    format: "mp3",
    filen: { egen: { ...TAGGARNA, genre: "" }, id3v1: ANDRA },
    vantat: { ...LASTA, genrer: [] },
  },
  {
    fallet: "ID3v1 används när ID3v2 saknas helt",
    format: "mp3",
    filen: { id3v1: TAGGARNA },
    vantat: LASTA,
  },
  {
    fallet: "Vorbis-kommentarerna gäller när ID3v1 säger något annat",
    format: "flac",
    filen: { egen: TAGGARNA, id3v1: ANDRA },
    vantat: LASTA,
  },
  {
    fallet: "ID3v2 gäller när RIFF INFO säger något annat",
    format: "wav",
    filen: { egen: TAGGARNA, riffInfo: ANDRA },
    vantat: LASTA,
  },
  {
    fallet: "RIFF INFO används när ID3v2 saknas helt",
    format: "wav",
    filen: { riffInfo: TAGGARNA },
    vantat: LASTA,
  },
])("$fallet ($format)", async ({ format, filen, vantat }) => {
  expect(await lasTaggarna(`natt.${format}`, ljudfil(format, filen))).toEqual(vantat);
});

const ORDNINGARNA = [
  { forst: 3, sedan: 4 },
  { forst: 4, sedan: 3 },
] as const;

interface Tvataggsfallet {
  readonly fallet: string;
  readonly forsta: Taggfalten;
  readonly andra: Taggfalten;
  readonly id3v1?: Taggfalten;
  readonly vantat: object;
}

const TVATAGGSFALLEN: readonly Tvataggsfallet[] = [
  // Tabellen i specens Clarifications (FR-007a).
  {
    fallet: "den första gäller och fälten som saknas där hämtas ur nästa",
    forsta: { genre: "2 RADIO ROCK", titel: "Natt" },
    andra: { artist: "Ture Turbot", titel: "Dag" },
    vantat: { genrer: ["2 RADIO ROCK"], artister: ["Ture Turbot"], titel: "Natt" },
  },
  {
    fallet: "ett fält med bara blanksteg i den första hämtas ur nästa",
    forsta: { genre: "  ", artist: "Ture Turbot", titel: "Natt" },
    andra: { genre: "House", artist: "Stig Spigg", titel: "Dag" },
    vantat: { genrer: ["House"], artister: ["Ture Turbot"], titel: "Natt" },
  },
  {
    fallet: "artisterna läggs inte ihop, och genren hämtas ur nästa",
    forsta: { artist: "Ture Turbot", titel: "Natt" },
    andra: { genre: "House", artist: "Stig Spigg" },
    vantat: { genrer: ["House"], artister: ["Ture Turbot"], titel: "Natt" },
  },
  {
    fallet: "ID3v1 fyller inte ett fält som saknas i båda",
    forsta: { genre: "House" },
    andra: { artist: "Ture Turbot" },
    id3v1: ANDRA,
    vantat: { genrer: ["House"], artister: ["Ture Turbot"], titel: null },
  },
];

test.each(TVATAGGSFALLEN.flatMap((fall) => ORDNINGARNA.map((en) => ({ ...fall, ...en }))))(
  "med ID3v2.$forst före ID3v2.$sedan: $fallet",
  async ({ forst, sedan, forsta, andra, id3v1, vantat }) => {
    const innehall = ljudfil("mp3", {
      egen: forsta,
      id3version: forst,
      flerId3v2: [{ id3version: sedan, falten: andra }],
      ...(id3v1 === undefined ? {} : { id3v1 }),
    });

    expect(await lasTaggarna("natt.mp3", innehall)).toEqual({ ...OSIGNERAD, ...vantat });
  },
);

// Med samma version slår music-metadata ihop taggarna: den senare gäller när de säger olika, och
// inget fält får gå förlorat (FR-007a, Känd gräns i R17 punkt 2).
const SAMMA_VERSION = [
  {
    fallet: "genren i den första och artisten i den andra läses båda",
    forsta: { genre: "House" },
    andra: { artist: "Ture Turbot" },
    vantat: { genrer: ["House"], artister: ["Ture Turbot"], titel: null },
  },
  {
    fallet: "genren i den första används när den är tom i den andra",
    forsta: TAGGARNA,
    andra: { genre: "  " },
    vantat: LASTA,
  },
  {
    fallet: "den senare gäller när de säger olika, och artisterna läggs inte ihop",
    forsta: TAGGARNA,
    andra: ANDRA,
    vantat: { genrer: ["Pop"], artister: ["Stig Spigg"], titel: "Kväll" },
  },
  {
    fallet: "titeln i den andra läses när den är bara blanksteg i den första",
    forsta: { ...TAGGARNA, titel: "  " },
    andra: { titel: "Kväll" },
    vantat: { ...LASTA, titel: "Kväll" },
  },
] as const;

test.each(
  SAMMA_VERSION.flatMap((fall) => ([3, 4] as const).map((version) => ({ ...fall, version }))),
)("med ID3v2.$version två gånger: $fallet", async ({ version, forsta, andra, vantat }) => {
  const innehall = ljudfil("mp3", {
    egen: forsta,
    id3version: version,
    flerId3v2: [{ id3version: version, falten: andra }],
  });

  expect(await lasTaggarna("natt.mp3", innehall)).toEqual({ ...OSIGNERAD, ...vantat });
});

test("ett snedstreck delar varken genren, artisten eller titeln", async () => {
  const egen = { genre: "R&B/Soul", artist: "Ture Turbot/Stig Spigg", titel: "Natt/Kväll" };

  expect(await lasTaggarna("natt.mp3", ljudfil("mp3", { egen }))).toEqual({
    genrer: ["R&B/Soul"],
    artister: ["Ture Turbot/Stig Spigg"],
    titel: "Natt/Kväll",
    ...OSIGNERAD,
  });
});

test.each([
  { taggen: "Vorbis-kommentarerna", format: "flac", id3version: 3 },
  { taggen: "Vorbis-kommentarerna", format: "ogg", id3version: 3 },
  { taggen: "ilst", format: "m4a", id3version: 3 },
  { taggen: "ID3v2.4", format: "mp3", id3version: 4 },
] as const)(
  "alla artistvärden i $taggen läses i ordning ($format)",
  async ({ format, id3version }) => {
    const artist = ["Ture Turbot", "Stig Spigg", "Gädda, Gun"];
    const innehall = ljudfil(format, { id3version, egen: { ...TAGGARNA, artist } });

    expect(await lasTaggarna(`natt.${format}`, innehall)).toEqual({ ...LASTA, artister: artist });
  },
);

test("genre, artist och titel läses ur ID3v2.2", async () => {
  const innehall = ljudfil("mp3", { id3version: 2, egen: TAGGARNA });

  expect(await lasTaggarna("natt.mp3", innehall)).toEqual(LASTA);
});

// Pop är nummer 13 i ID3v1 och House nummer 35, och atomen `gnre` räknar från ett.
const GNRE_POP = 14;
const GNRE_HOUSE = 36;

interface Genrefallet {
  readonly fallet: string;
  /** Genren i `©gen`. Utelämnad saknas atomen. */
  readonly gen?: string | readonly string[];
  readonly nummer: number;
  readonly genrer: readonly string[];
}

const GENREFALLEN: readonly Genrefallet[] = [
  // Tabellen i specens Clarifications (FR-007b).
  {
    fallet: "©gen gäller när gnre säger något annat",
    gen: "2 RADIO ROCK",
    nummer: GNRE_POP,
    genrer: ["2 RADIO ROCK"],
  },
  { fallet: "gnre används när ©gen är tom", gen: "", nummer: GNRE_HOUSE, genrer: ["House"] },
  {
    fallet: "gnre används när ©gen bara har blanksteg",
    gen: "  ",
    nummer: GNRE_HOUSE,
    genrer: ["House"],
  },
  { fallet: "gnre används när ©gen saknas", nummer: GNRE_HOUSE, genrer: ["House"] },
  // Genrerna tas helt från ett av fälten (R17 punkt 2).
  {
    fallet: "flera värden i ©gen behåller sin ordning, utan genren i gnre",
    gen: ["2 RADIO ROCK", "House", "Disco"],
    nummer: GNRE_POP,
    genrer: ["2 RADIO ROCK", "House", "Disco"],
  },
  {
    fallet: "©gen gäller när bara dess första värde är blanksteg",
    gen: ["  ", "House"],
    nummer: GNRE_POP,
    genrer: ["House"],
  },
];

const GNRES_PLATSER = ["före", "efter"] as const;

test.each(GENREFALLEN.flatMap((fall) => GNRES_PLATSER.map((plats) => ({ ...fall, plats }))))(
  "med gnre $plats textfälten i M4A: $fallet",
  async ({ gen, nummer, plats, genrer }) => {
    const { artist, titel } = TAGGARNA;
    const egen = { artist, titel, ...(gen === undefined ? {} : { genre: gen }) };
    const innehall = ljudfil("m4a", { egen, gnre: { nummer, plats } });

    expect(await lasTaggarna("natt.m4a", innehall)).toEqual({ ...LASTA, genrer });
  },
);

test("en ljudfil utan taggar går att tolka och saknar alla tre fälten", async () => {
  expect(await lasTaggarna("tyst.wav", ljudfil("wav"))).toEqual(INGA);
});

// Signalen avbryter läsningarna som pågår när körningen slutar (T171, R15 punkt 3).
test.each(LJUDFORMATEN)("varje läsning av %s får signalen som avbryter den", async (format) => {
  const innehall = ljudfil(format, { egen: TAGGARNA });
  const { signal } = new AbortController();
  const signaler: unknown[] = [];
  const lasaren = skapaTagglasare({
    lasIntervall: (_id, start, slut, lasningens) => {
      signaler.push(lasningens);
      return Promise.resolve(new Uint8Array(innehall.subarray(start, slut + 1)));
    },
  });

  await lasaren.las({ id: FILENS_ID, namn: `natt.${format}`, storlek: innehall.length }, signal);

  expect(signaler).not.toEqual([]);
  expect(signaler.filter((en) => en !== signal)).toEqual([]);
});

test("ändelsen med versaler är samma ljudformat", async () => {
  expect(await lasTaggarna("NATT.MP3", ljudfil("mp3", { egen: TAGGARNA }))).toEqual(LASTA);
});

// Specen räknar M4A och AAC som ett ljudformat (R17, Val i koden), och AIFF har två ändelser.
test.each([
  { format: "m4a", andelse: "aac" },
  { format: "aac", andelse: "m4a" },
  { format: "aiff", andelse: "aif" },
] as const)("$format med ändelsen .$andelse går att läsa", async ({ format, andelse }) => {
  const innehall = ljudfil(format, { egen: TAGGARNA });

  expect(await lasTaggarna(`natt.${andelse}`, innehall)).toEqual(LASTA);
});

// M4A och AAC är ett ljudformat i specen, så de paras inte ihop med varandra här.
test.each([
  { format: "mp3", andelse: "wav" },
  { format: "flac", andelse: "mp3" },
  { format: "m4a", andelse: "mp3" },
  { format: "aac", andelse: "mp3" },
  { format: "aiff", andelse: "wav" },
  { format: "wav", andelse: "aiff" },
  { format: "ogg", andelse: "flac" },
  { format: "mp3", andelse: "m4a" },
  { format: "mp3", andelse: "ogg" },
] as const)("$format med ändelsen .$andelse går inte att tolka", async ({ format, andelse }) => {
  const innehall = ljudfil(format, { egen: TAGGARNA });

  expect(await lasTaggarna(`natt.${andelse}`, innehall)).toBeNull();
});

test.each([
  { fallet: "text", innehall: Buffer.from("Det här är inte ljud. ".repeat(200)) },
  { fallet: "en tom fil", innehall: Buffer.alloc(0) },
])("$fallet med en ljudfils ändelse går inte att tolka", async ({ innehall }) => {
  expect(await lasTaggarna("natt.mp3", innehall)).toBeNull();
});

// Ett fel från Drive avslutar körningen (R16 punkt 6). Blev det "går inte att tolka" skulle en
// hel fil hamna i Manuell hantering.
test.each(LJUDFORMATEN)(
  "ett fel från Drive kastas vidare vid varje läsning av %s",
  async (format) => {
    const filen = { namn: `natt.${format}`, innehall: ljudfil(format, { egen: TAGGARNA }) };
    const { taggarna, intervallen } = enLasning(filen);
    await taggarna;

    const utfallen = await Promise.allSettled(
      intervallen.map((_, felVid) => enLasning({ ...filen, felVid }).taggarna),
    );

    expect(utfallen).not.toHaveLength(0);
    expect(utfallen).toEqual(utfallen.map(() => ({ status: "rejected", reason: DRIVEFELET })));
  },
);
