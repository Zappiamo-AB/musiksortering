// Taggarna i de påhittade ljudfilerna (T069), byggda byte för byte efter varje taggformat, så att
// testerna av läsningen inte hänger på att biblioteket som läser också har skrivit filen.
//
// Varje format utom ID3v1 bär också fält som sorteringen inte får använda (FR-007).

/** Taggarna som sorteringen behöver. Ett fält som utelämnas finns inte i filen. */
export interface Taggfalten {
  readonly genre?: string;
  /** Flera värden skrivs på taggformatets eget sätt. */
  readonly artist?: string | readonly string[];
  readonly titel?: string;
}

/** Fälten som sorteringen inte använder (FR-007). Texterna är påhittade. */
export const OVRIGA_FALT = {
  kommentar: "Påhittad kommentar",
  kodadAv: "Påhittad kodare",
} as const;

/** En png-signatur följd av nollor. Den räcker för att läsas som en omslagsbild. */
const omslaget = (nollor: number): Buffer =>
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(nollor),
  ]);

const OMSLAGSBYTE = 200;
const OMSLAG = omslaget(OMSLAGSBYTE);

type Faltnamnen = Readonly<Record<keyof Taggfalten, string>>;

/** Ett textfält med taggformatets eget namn och dess värden. */
interface Textfaltet {
  readonly namn: string;
  readonly texter: readonly string[];
}

/** Fälten i filen: taggarna som finns, och de två som sorteringen inte använder. */
const textfalten = (
  falten: Taggfalten,
  namnen: Faltnamnen,
  ovriga: readonly Textfaltet[],
): Textfaltet[] => [
  ...(["titel", "artist", "genre"] as const).flatMap((falt) => {
    const text = falten[falt];
    return text === undefined ? [] : [{ namn: namnen[falt], texter: [text].flat() }];
  }),
  ...ovriga,
];

export const uint32BE = (tal: number): Buffer => {
  const byten = Buffer.alloc(4);
  byten.writeUInt32BE(tal);
  return byten;
};

export const uint32LE = (tal: number): Buffer => {
  const byten = Buffer.alloc(4);
  byten.writeUInt32LE(tal);
  return byten;
};

// ID3v2.3, och 2.4 när testet begär det: MP3, AAC, AIFF och WAV.

/** Versionerna av ID3v2. I 2.4 har en textram flera värden, och ramens storlek är synksäker. */
export type Id3version = 3 | 4;

const utf16 = (text: string): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);

/** Storleken har sju bitar per byte, i huvudet och i ramarna i 2.4. */
const synksaker = (tal: number): Buffer =>
  Buffer.from([21, 14, 7, 0].map((bitar) => (tal >> bitar) & 0x7f));

type Rambyggaren = (id: string, ...delar: readonly Buffer[]) => Buffer;

const id3Ramar =
  (version: Id3version): Rambyggaren =>
  (id, ...delar) => {
    const innehall = Buffer.concat(delar);
    const storleken = version === 4 ? synksaker : uint32BE;
    return Buffer.concat([
      Buffer.from(id, "latin1"),
      storleken(innehall.length),
      Buffer.alloc(2),
      innehall,
    ]);
  };

const UTF16 = Buffer.from([1]);
const LATIN1 = Buffer.from([0]);

export const id3v2 = (
  falten: Taggfalten,
  version: Id3version = 3,
  omslagsbyte = OMSLAGSBYTE,
): Buffer => {
  const id3Ram = id3Ramar(version);
  const ramarna = Buffer.concat([
    ...textfalten(falten, { titel: "TIT2", artist: "TPE1", genre: "TCON" }, [
      { namn: "TENC", texter: [OVRIGA_FALT.kodadAv] },
    ]).map(({ namn, texter }) => id3Ram(namn, UTF16, utf16(texter.join("\0")))),
    id3Ram("COMM", UTF16, Buffer.from("swe", "latin1"), utf16("\0"), utf16(OVRIGA_FALT.kommentar)),
    id3Ram("APIC", LATIN1, Buffer.from("image/png\0\x03\0", "latin1"), omslaget(omslagsbyte)),
  ]);
  return Buffer.concat([
    Buffer.from("ID3", "latin1"),
    Buffer.from([version, 0, 0]),
    synksaker(ramarna.length),
    ramarna,
  ]);
};

// ID3v1: de sista 128 byten i en fil.

/** Genrernas nummer i ID3v1, för genrerna i specens exempel. */
const ID3V1_GENRER: Readonly<Record<string, number>> = { Disco: 4, Pop: 13, House: 35 };
const ID3V1_INGEN_GENRE = 255;

export const id3v1 = ({ genre = "", artist = "", titel = "" }: Taggfalten): Buffer => {
  const taggen = Buffer.alloc(128);
  taggen.write("TAG", 0, "latin1");
  taggen.write(titel, 3, 30, "latin1");
  taggen.write([artist].flat().join("/"), 33, 30, "latin1");
  taggen.writeUInt8(ID3V1_GENRER[genre] ?? ID3V1_INGEN_GENRE, 127);
  return taggen;
};

// Vorbis-kommentarer: FLAC och Ogg.

const medLangden = (innehall: Buffer): Buffer =>
  Buffer.concat([uint32LE(innehall.length), innehall]);

/** Ogg bär omslagsbilden som en kommentar, och FLAC som ett eget block. */
export const bildkommentar = (): Textfaltet => ({
  namn: "METADATA_BLOCK_PICTURE",
  texter: [flacbild().toString("base64")],
});

export const vorbiskommentarer = (
  falten: Taggfalten,
  ovriga: readonly Textfaltet[] = [],
): Buffer => {
  const kommentarerna = textfalten(falten, { titel: "TITLE", artist: "ARTIST", genre: "GENRE" }, [
    { namn: "COMMENT", texter: [OVRIGA_FALT.kommentar] },
    { namn: "ENCODEDBY", texter: [OVRIGA_FALT.kodadAv] },
    ...ovriga,
  ]).flatMap(({ namn, texter }) =>
    texter.map((text) => medLangden(Buffer.from(`${namn}=${text}`, "utf8"))),
  );
  return Buffer.concat([
    medLangden(Buffer.from("tyst", "utf8")),
    uint32LE(kommentarerna.length),
    ...kommentarerna,
  ]);
};

/** Omslagsbilden som ett bildblock i FLAC. */
export const flacbild = (): Buffer => {
  const mimetypen = Buffer.from("image/png", "latin1");
  return Buffer.concat([
    uint32BE(3),
    uint32BE(mimetypen.length),
    mimetypen,
    Buffer.alloc(20),
    uint32BE(OMSLAG.length),
    OMSLAG,
  ]);
};

// RIFF INFO: WAV.

/** Ett stycke i RIFF, utfyllt till jämn längd. */
export const riffstycke = (id: string, innehall: Buffer): Buffer =>
  Buffer.concat([
    Buffer.from(id, "latin1"),
    uint32LE(innehall.length),
    innehall,
    Buffer.alloc(innehall.length % 2),
  ]);

export const riffInfo = (falten: Taggfalten): Buffer => {
  const styckena = textfalten(falten, { titel: "INAM", artist: "IART", genre: "IGNR" }, [
    { namn: "ICMT", texter: [OVRIGA_FALT.kommentar] },
    { namn: "ISFT", texter: [OVRIGA_FALT.kodadAv] },
  ]).map(({ namn, texter }) => riffstycke(namn, Buffer.from(`${texter.join("/")}\0`, "utf8")));
  return riffstycke("LIST", Buffer.concat([Buffer.from("INFO", "latin1"), ...styckena]));
};

// ilst: M4A.

/** En atom i MP4: längden, namnet och innehållet. */
export const atom = (namn: string, ...delar: readonly Buffer[]): Buffer => {
  const innehall = Buffer.concat(delar);
  return Buffer.concat([uint32BE(innehall.length + 8), Buffer.from(namn, "latin1"), innehall]);
};

const ILST_TEXT = 1;
const ILST_PNG = 14;

const ilstVarde = (typ: number, vardet: Buffer): Buffer =>
  atom("data", uint32BE(typ), Buffer.alloc(4), vardet);

export const ilst = (falten: Taggfalten): Buffer => {
  const namnen = { titel: "\u00a9nam", artist: "\u00a9ART", genre: "\u00a9gen" };
  const texterna = textfalten(falten, namnen, [
    { namn: "\u00a9cmt", texter: [OVRIGA_FALT.kommentar] },
    { namn: "\u00a9too", texter: [OVRIGA_FALT.kodadAv] },
  ]).map(({ namn, texter }) =>
    atom(namn, ...texter.map((text) => ilstVarde(ILST_TEXT, Buffer.from(text, "utf8")))),
  );
  return atom("ilst", ...texterna, atom("covr", ilstVarde(ILST_PNG, OMSLAG)));
};
