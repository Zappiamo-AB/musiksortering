// Taggarna i de påhittade ljudfilerna (T069), byggda byte för byte efter varje taggformat, så att
// testerna av läsningen inte hänger på att biblioteket som läser också har skrivit filen.
//
// Varje format utom ID3v1 bär också fält som sorteringen inte får använda (FR-007).

/** Taggarna som sorteringen behöver. Ett fält som utelämnas finns inte i filen. */
export interface Taggfalten {
  /** Flera värden skrivs på taggformatets eget sätt. ID3v1 har bara plats för det första. */
  readonly genre?: string | readonly string[];
  /** Flera värden skrivs på taggformatets eget sätt. */
  readonly artist?: string | readonly string[];
  readonly titel?: string;
  /** Genreredigerarens signatur (R26 punkt 2). ID3v1 och RIFF INFO har inget fält för den. */
  readonly signatur?: string;
}

/** Signaturens fält i ID3v2 och Vorbis, och efter `----:se.zappiamo:` i M4A (R26 punkt 2). */
const SIGNATURENS_FALT = "MUSIKSORTERING_GENRE";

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

type Faltnamnen = Readonly<Record<"genre" | "artist" | "titel", string>>;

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

/** Signaturen byggd med funktionen, eller inget när filen saknar den. */
const signaturen = <Byggd>(
  { signatur }: Taggfalten,
  bygg: (signatur: string) => Byggd,
): readonly Byggd[] => (signatur === undefined ? [] : [bygg(signatur)]);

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

// ID3v2.3, och 2.2 eller 2.4 när testet begär det: MP3, AAC, AIFF och WAV.

/**
 * Versionerna av ID3v2. I 2.2 har ramarna egna namn på tre tecken och ett kortare huvud. I 2.4 har
 * en textram flera värden, och ramens storlek är synksäker.
 */
export type Id3version = 2 | 3 | 4;

const utf16 = (text: string): Buffer =>
  Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);

/** Storleken har sju bitar per byte, i huvudet och i ramarna i 2.4. */
const synksaker = (tal: number): Buffer =>
  Buffer.from([21, 14, 7, 0].map((bitar) => (tal >> bitar) & 0x7f));

/** Det som skiljer versionerna åt i en ram. */
interface Ramformatet {
  readonly namnen: Faltnamnen;
  readonly kodadAv: string;
  readonly kommentar: string;
  readonly omslag: string;
  /** Ramen för ett textfält med ett eget namn. */
  readonly egetFalt: string;
  /** Omslagsbildens format, som det skrivs i ramen. */
  readonly bildformat: string;
  /** Det som står mellan ramens namn och dess innehåll: storleken, och flaggorna när de finns. */
  readonly efterNamnet: (storlek: number) => Buffer;
}

const FYRA_TECKEN = {
  namnen: { titel: "TIT2", artist: "TPE1", genre: "TCON" },
  kodadAv: "TENC",
  kommentar: "COMM",
  omslag: "APIC",
  egetFalt: "TXXX",
  bildformat: "image/png\0",
} as const;

const RAMFORMATEN: Readonly<Record<Id3version, Ramformatet>> = {
  2: {
    namnen: { titel: "TT2", artist: "TP1", genre: "TCO" },
    kodadAv: "TEN",
    kommentar: "COM",
    omslag: "PIC",
    egetFalt: "TXX",
    bildformat: "PNG",
    efterNamnet: (storlek) => uint32BE(storlek).subarray(1),
  },
  3: {
    ...FYRA_TECKEN,
    efterNamnet: (storlek) => Buffer.concat([uint32BE(storlek), Buffer.alloc(2)]),
  },
  4: {
    ...FYRA_TECKEN,
    efterNamnet: (storlek) => Buffer.concat([synksaker(storlek), Buffer.alloc(2)]),
  },
};

const UTF16 = Buffer.from([1]);
const LATIN1 = Buffer.from([0]);

export const id3v2 = (
  falten: Taggfalten,
  version: Id3version = 3,
  omslagsbyte = OMSLAGSBYTE,
): Buffer => {
  const { namnen, kodadAv, kommentar, omslag, egetFalt, bildformat, efterNamnet } =
    RAMFORMATEN[version];
  const id3Ram = (id: string, ...delar: readonly Buffer[]): Buffer => {
    const innehall = Buffer.concat(delar);
    return Buffer.concat([Buffer.from(id, "latin1"), efterNamnet(innehall.length), innehall]);
  };
  const ramarna = Buffer.concat([
    ...textfalten(falten, namnen, [{ namn: kodadAv, texter: [OVRIGA_FALT.kodadAv] }]).map(
      ({ namn, texter }) => id3Ram(namn, UTF16, utf16(texter.join("\0"))),
    ),
    ...signaturen(falten, (signatur) =>
      id3Ram(egetFalt, UTF16, utf16(`${SIGNATURENS_FALT}\0`), utf16(signatur)),
    ),
    id3Ram(
      kommentar,
      UTF16,
      Buffer.from("swe", "latin1"),
      utf16("\0"),
      utf16(OVRIGA_FALT.kommentar),
    ),
    id3Ram(omslag, LATIN1, Buffer.from(`${bildformat}\x03\0`, "latin1"), omslaget(omslagsbyte)),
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
  const [forsta = ""] = [genre].flat();
  taggen.writeUInt8(ID3V1_GENRER[forsta] ?? ID3V1_INGEN_GENRE, 127);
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
    ...signaturen(falten, (signatur) => ({ namn: SIGNATURENS_FALT, texter: [signatur] })),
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

const ILST_BINART = 0;
const ILST_TEXT = 1;
const ILST_PNG = 14;

const ilstVarde = (typ: number, vardet: Buffer): Buffer =>
  atom("data", uint32BE(typ), Buffer.alloc(4), vardet);

/** Atomen `gnre`, med genren som numret i ID3v1 plus ett. */
export interface Gnre {
  readonly nummer: number;
  /** Platsen i `ilst`: före eller efter textfälten, och därmed före eller efter `©gen`. */
  readonly plats: "före" | "efter";
}

/** Genren som ett nummer i två byte, när atomen ska stå på platsen. */
const gnrePa = (plats: Gnre["plats"], gnre: Gnre | undefined): Buffer[] =>
  gnre?.plats === plats
    ? [atom("gnre", ilstVarde(ILST_BINART, Buffer.from([gnre.nummer >> 8, gnre.nummer & 0xff])))]
    : [];

/** Signaturens atom, `----:se.zappiamo:MUSIKSORTERING_GENRE`. */
const egenAtom = (signatur: string): Buffer =>
  atom(
    "----",
    atom("mean", Buffer.alloc(4), Buffer.from("se.zappiamo", "latin1")),
    atom("name", Buffer.alloc(4), Buffer.from(SIGNATURENS_FALT, "latin1")),
    ilstVarde(ILST_TEXT, Buffer.from(signatur, "utf8")),
  );

export const ilst = (falten: Taggfalten, gnre?: Gnre): Buffer => {
  const namnen = { titel: "\u00a9nam", artist: "\u00a9ART", genre: "\u00a9gen" };
  const texterna = textfalten(falten, namnen, [
    { namn: "\u00a9cmt", texter: [OVRIGA_FALT.kommentar] },
    { namn: "\u00a9too", texter: [OVRIGA_FALT.kodadAv] },
  ]).map(({ namn, texter }) =>
    atom(namn, ...texter.map((text) => ilstVarde(ILST_TEXT, Buffer.from(text, "utf8")))),
  );
  return atom(
    "ilst",
    ...gnrePa("före", gnre),
    ...texterna,
    ...gnrePa("efter", gnre),
    ...signaturen(falten, egenAtom),
    atom("covr", ilstVarde(ILST_PNG, OMSLAG)),
  );
};
