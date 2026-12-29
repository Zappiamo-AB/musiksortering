// Taggadaptern mot påhittade ljudfiler i minnet (T077, FR-007, FR-008a och R17 punkt 1, 2, 3 och
// 8 i specs/002-sortering).
import { expect, test } from "vitest";

import { skapaTagglasare } from "../../../src/sortering/adaptrar/taggar.ts";
import { ljudfil, LJUDFORMATEN, type Ljudfilen } from "../../hjalp/ljudfiler.ts";
import { tystWav } from "../../hjalp/roktest.ts";

const TAGGARNA = { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" };
const LASTA = { genrer: ["House"], artister: ["Ture Turbot"], titel: "Natt i Linköping" };
const ANDRA = { genre: "Pop", artist: "Stig Spigg", titel: "Kväll" };
const INGA = { genrer: [], artister: [], titel: null };

const FILENS_ID = "pahittat-id";

/** Ett byteintervall med första och sista byten, som i rubriken `Range`. */
type Intervallet = readonly [start: number, slut: number];

interface Lasningen {
  readonly namn: string;
  readonly innehall: Buffer;
  /** Numret på läsningen som Drive inte svarar på, räknat från noll. */
  readonly felVid?: number;
}

const DRIVEFELET = new Error("Drive svarade inte");

/** Drive svarar 416 på ett intervall som börjar efter filens slut. */
const kontrollera = ([start]: Intervallet, storlek: number): void => {
  if (start >= storlek) {
    throw new Error("416: intervallet ligger utanför filen");
  }
};

/** Läser taggarna ur filen genom en Drive som bara har filen och bara ger byteintervall. */
const enLasning = ({ namn, innehall, felVid }: Lasningen) => {
  const intervallen: Intervallet[] = [];
  const lasIntervall = (id: string, start: number, slut: number): Promise<Uint8Array> => {
    expect(id).toBe(FILENS_ID);
    intervallen.push([start, slut]);
    if (intervallen.length - 1 === felVid) {
      return Promise.reject(DRIVEFELET);
    }
    kontrollera([start, slut], innehall.length);
    return Promise.resolve(new Uint8Array(innehall.subarray(start, slut + 1)));
  };
  const lasaren = skapaTagglasare({ lasIntervall });
  const taggarna = lasaren.las({ id: FILENS_ID, namn, storlek: innehall.length });
  return { taggarna, intervallen };
};

const lasTaggarna = (namn: string, innehall: Buffer) => enLasning({ namn, innehall }).taggarna;

test.each(LJUDFORMATEN)("bara genre, artist och titel lämnar adaptern ur %s", async (format) => {
  const innehall = ljudfil(format, { egen: TAGGARNA });

  expect(await lasTaggarna(`natt.${format}`, innehall)).toEqual(LASTA);
});

// Specen har ingen gräns i byte. En tiondel av filen visar att ljudet inte laddas ned.
test.each(LJUDFORMATEN)("bara en liten del av en stor fil i %s läses", async (format) => {
  const innehall = ljudfil(format, { egen: TAGGARNA, ljudbyte: 20_000_000 });

  const { taggarna, intervallen } = enLasning({ namn: `natt.${format}`, innehall });

  expect(await taggarna).toEqual(LASTA);
  const lasta = intervallen.reduce((summa, [start, slut]) => summa + slut - start + 1, 0);
  expect(lasta).toBeGreaterThan(0);
  expect(lasta).toBeLessThan(innehall.length / 10);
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

test("ett snedstreck delar varken genren, artisten eller titeln", async () => {
  const egen = { genre: "R&B/Soul", artist: "Ture Turbot/Stig Spigg", titel: "Natt/Kväll" };

  expect(await lasTaggarna("natt.mp3", ljudfil("mp3", { egen }))).toEqual({
    genrer: ["R&B/Soul"],
    artister: ["Ture Turbot/Stig Spigg"],
    titel: "Natt/Kväll",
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

test("en ljudfil utan taggar går att tolka och saknar alla tre fälten", async () => {
  expect(await lasTaggarna("tyst.wav", tystWav())).toEqual(INGA);
});

test("ändelsen med versaler är samma ljudformat", async () => {
  expect(await lasTaggarna("NATT.MP3", ljudfil("mp3", { egen: TAGGARNA }))).toEqual(LASTA);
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
