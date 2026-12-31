// Påhittade ljudfiler i minnet, tystnad med taggar, i ljudformaten i specs/002-sortering/spec.md,
// avsnittet Assumptions (T069, R22 punkt 5). Inga ljudfiler ligger i repot.
//
// Behållaren och taggarna är riktiga. I FLAC, Ogg och M4A är ljudet bara nollor som inte går att
// spela upp, eftersom testerna läser taggarna och aldrig ljudet.
import {
  atom,
  bildkommentar,
  flacbild,
  id3v1,
  id3v2,
  ilst,
  riffInfo,
  riffstycke,
  uint32BE,
  uint32LE,
  vorbiskommentarer,
  type Id3version,
  type Taggfalten,
} from "./taggformat.ts";

/** Ljudformaten, med ändelsen som namn. */
export type Ljudformat = "mp3" | "flac" | "m4a" | "aac" | "aiff" | "wav" | "ogg";

/** En ID3v2-tagg med sin version. */
export interface Id3v2taggen {
  readonly id3version: Id3version;
  readonly falten: Taggfalten;
}

export interface Ljudfilen {
  /** Formatets egen tagg (R17 punkt 2). Utelämnad saknar filen den helt. */
  readonly egen?: Taggfalten;
  /** Versionen av ID3v2 i MP3. Utelämnad är den 2.3. */
  readonly id3version?: Id3version;
  /** ID3v2-taggarna som följer direkt efter den egna i MP3, i filens ordning (FR-007a). */
  readonly flerId3v2?: readonly Id3v2taggen[];
  /** Genren som ett nummer i atomen `gnre` i M4A: numret i ID3v1 plus ett. */
  readonly genrenummer?: number;
  /** Ungefär hur många byte omslagsbilden i ID3v2 tar i MP3. Utelämnad är den liten. */
  readonly omslagsbyte?: number;
  /** ID3v1 sist i filen. */
  readonly id3v1?: Taggfalten;
  /** RIFF INFO. Finns bara i WAV. */
  readonly riffInfo?: Taggfalten;
  /** Ungefär hur många byte ljudet tar. */
  readonly ljudbyte?: number;
}

type Byggaren = (filen: Ljudfilen, ljudbyte: number) => Buffer;

const LJUDBYTE = 4_000;
const SAMPLINGAR_PER_SEKUND = 44_100;

/** Taggen byggd med funktionen, eller inget när filen saknar den. */
const omDenFinns = (
  falten: Taggfalten | undefined,
  bygg: (falten: Taggfalten) => Buffer,
): Buffer => (falten === undefined ? Buffer.alloc(0) : bygg(falten));

/** Samma ram om och om igen, tills ljudet är så långt som det ska vara. */
const upprepad = (ramen: Buffer, ljudbyte: number): Buffer =>
  Buffer.concat(Array<Buffer>(Math.ceil(ljudbyte / ramen.length)).fill(ramen));

const uint16BE = (tal: number): Buffer => Buffer.from([tal >> 8, tal & 0xff]);
const uint16LE = (tal: number): Buffer => Buffer.from([tal & 0xff, tal >> 8]);

/** MPEG 1 Layer III, 128 kbit/s, 44,1 kHz och en kanal. En ram är 417 byte. */
const MP3_RAM = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0xc4]), Buffer.alloc(413)]);

const mp3: Byggaren = ({ egen, id3version, omslagsbyte, flerId3v2 = [] }, ljudbyte) =>
  Buffer.concat([
    omDenFinns(egen, (falten) => id3v2(falten, id3version, omslagsbyte)),
    ...flerId3v2.map((tagg) => id3v2(tagg.falten, tagg.id3version)),
    upprepad(MP3_RAM, ljudbyte),
  ]);

/** AAC LC i ADTS, 44,1 kHz och två kanaler. En ram är 256 byte. */
const AAC_RAM = Buffer.concat([
  Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x20, 0x1f, 0xfc]),
  Buffer.alloc(249),
]);

const aac: Byggaren = ({ egen }, ljudbyte) =>
  Buffer.concat([omDenFinns(egen, (falten) => id3v2(falten)), upprepad(AAC_RAM, ljudbyte)]);

/** PCM, en kanal och 16 bitar. Taggarna ligger efter ljudet. */
const wav: Byggaren = ({ egen, riffInfo: info }, ljudbyte) => {
  const formatet = Buffer.concat([
    uint16LE(1),
    uint16LE(1),
    uint32LE(SAMPLINGAR_PER_SEKUND),
    uint32LE(SAMPLINGAR_PER_SEKUND * 2),
    uint16LE(2),
    uint16LE(16),
  ]);
  return riffstycke(
    "RIFF",
    Buffer.concat([
      Buffer.from("WAVE", "latin1"),
      riffstycke("fmt ", formatet),
      riffstycke("data", Buffer.alloc(ljudbyte)),
      omDenFinns(info, riffInfo),
      omDenFinns(egen, (falten) => riffstycke("id3 ", id3v2(falten))),
    ]),
  );
};

/** Ett stycke i AIFF, utfyllt till jämn längd. */
const aiffstycke = (id: string, innehall: Buffer): Buffer =>
  Buffer.concat([
    Buffer.from(id, "latin1"),
    uint32BE(innehall.length),
    innehall,
    Buffer.alloc(innehall.length % 2),
  ]);

/** 44 100 som ett flyttal med 80 bitar. */
const AIFF_44100 = Buffer.from([0x40, 0x0e, 0xac, 0x44, 0, 0, 0, 0, 0, 0]);

/** PCM, en kanal och 16 bitar. Taggarna ligger efter ljudet. */
const aiff: Byggaren = ({ egen }, ljudbyte) =>
  aiffstycke(
    "FORM",
    Buffer.concat([
      Buffer.from("AIFF", "latin1"),
      aiffstycke(
        "COMM",
        Buffer.concat([uint16BE(1), uint32BE(ljudbyte / 2), uint16BE(16), AIFF_44100]),
      ),
      aiffstycke("SSND", Buffer.alloc(8 + ljudbyte)),
      omDenFinns(egen, (falten) => aiffstycke("ID3 ", id3v2(falten))),
    ]),
  );

const FLAC_STREAMINFO = 0;
const FLAC_VORBISKOMMENTARER = 4;
const FLAC_BILD = 6;
const FLAC_UTFYLLNAD_SIST = 0x81;

/** Ett metadatablock: typen, längden i tre byte och innehållet. */
const flacblock = (typ: number, innehall: Buffer): Buffer =>
  Buffer.concat([Buffer.from([typ]), uint32BE(innehall.length).subarray(1), innehall]);

/** Blockstorleken 4096, 44,1 kHz, en kanal och 16 bitar. */
const STREAMINFO = Buffer.concat([
  uint16BE(4096),
  uint16BE(4096),
  Buffer.alloc(6),
  Buffer.from([0x0a, 0xc4, 0x40, 0xf0]),
  uint32BE(SAMPLINGAR_PER_SEKUND),
  Buffer.alloc(16),
]);

const flac: Byggaren = ({ egen }, ljudbyte) =>
  Buffer.concat([
    Buffer.from("fLaC", "latin1"),
    flacblock(FLAC_STREAMINFO, STREAMINFO),
    omDenFinns(egen, (falten) => flacblock(FLAC_VORBISKOMMENTARER, vorbiskommentarer(falten))),
    omDenFinns(egen, () => flacblock(FLAC_BILD, flacbild())),
    flacblock(FLAC_UTFYLLNAD_SIST, Buffer.alloc(16)),
    Buffer.alloc(ljudbyte),
  ]);

/** Ett steg i Oggs kontrollsumma: CRC-32 med polynomet 0x04c11db7, utan spegling. */
const crcBit = (crc: number): number =>
  ((crc & 0x80000000) === 0 ? crc << 1 : (crc << 1) ^ 0x04c11db7) >>> 0;

const CRC_TABELL = Array.from({ length: 256 }, (_, byte) =>
  Array.from({ length: 8 }).reduce<number>(crcBit, (byte << 24) >>> 0),
);

const oggCrc = (byten: Buffer): number =>
  byten.reduce(
    (crc, byte) => ((crc << 8) ^ (CRC_TABELL[((crc >>> 24) ^ byte) & 0xff] ?? 0)) >>> 0,
    0,
  );

/** Paketets längd som segment: 255 så länge det räcker, och sedan resten. */
const segmenten = (paketet: Buffer): number[] => [
  ...Array<number>(Math.floor(paketet.length / 255)).fill(255),
  paketet.length % 255,
];

interface Oggsida {
  /** 2 för strömmens första sida, 4 för den sista och 0 för de andra. */
  readonly typ: number;
  readonly nummer: number;
  readonly position: number;
  readonly paketen: readonly Buffer[];
}

const oggsida = ({ typ, nummer, position, paketen }: Oggsida): Buffer => {
  const langderna = paketen.flatMap(segmenten);
  const sidan = Buffer.concat([
    Buffer.from("OggS\0", "latin1"),
    Buffer.from([typ]),
    uint32LE(position),
    Buffer.alloc(4),
    uint32LE(1),
    uint32LE(nummer),
    Buffer.alloc(4),
    Buffer.from([langderna.length, ...langderna]),
    ...paketen,
  ]);
  sidan.writeUInt32LE(oggCrc(sidan), 22);
  return sidan;
};

/** Ett av de tre inledande paketen i Vorbis, med den avslutande ramen. */
const vorbispaket = (typ: number, innehall: Buffer): Buffer =>
  Buffer.concat([Buffer.from([typ]), Buffer.from("vorbis", "latin1"), innehall, Buffer.from([1])]);

/** Version 0, en kanal, 44,1 kHz och blockstorlekarna 256 och 2048. */
const VORBIS_FORMATET = Buffer.concat([
  Buffer.alloc(4),
  Buffer.from([1]),
  uint32LE(SAMPLINGAR_PER_SEKUND),
  Buffer.alloc(12),
  Buffer.from([0xb8]),
]);

const OGG_LJUD_PER_SIDA = 60_000;

const oggLjudet = (ljudbyte: number): Buffer[] => {
  const antal = Math.ceil(ljudbyte / OGG_LJUD_PER_SIDA);
  return Array.from({ length: antal }, (_, sida) =>
    oggsida({
      typ: sida === antal - 1 ? 4 : 0,
      nummer: sida + 2,
      position: (sida + 1) * SAMPLINGAR_PER_SEKUND,
      paketen: [Buffer.alloc(Math.min(ljudbyte, OGG_LJUD_PER_SIDA))],
    }),
  );
};

/** Vorbis kräver ett kommentarspaket. Utan taggar är det tomt. */
const INGA_KOMMENTARER = Buffer.alloc(8);

const ogg: Byggaren = ({ egen }, ljudbyte) => {
  const kommentarerna =
    egen === undefined ? INGA_KOMMENTARER : vorbiskommentarer(egen, [bildkommentar()]);
  return Buffer.concat([
    oggsida({ typ: 2, nummer: 0, position: 0, paketen: [vorbispaket(1, VORBIS_FORMATET)] }),
    oggsida({
      typ: 0,
      nummer: 1,
      position: 0,
      paketen: [vorbispaket(3, kommentarerna), vorbispaket(5, Buffer.alloc(16))],
    }),
    ...oggLjudet(ljudbyte),
  ]);
};

const hanteraren = (typ: string): Buffer =>
  atom("hdlr", Buffer.alloc(8), Buffer.from(typ, "latin1"), Buffer.alloc(13));

/** Tiderna skapad och ändrad är noll. Skalan och längden är en sekund. */
const EN_SEKUND = Buffer.concat([
  Buffer.alloc(12),
  uint32BE(SAMPLINGAR_PER_SEKUND),
  uint32BE(SAMPLINGAR_PER_SEKUND),
]);

/** AAC, två kanaler, 16 bitar och 44,1 kHz. */
const MP4A = atom(
  "mp4a",
  Buffer.alloc(6),
  uint16BE(1),
  Buffer.alloc(8),
  uint16BE(2),
  uint16BE(16),
  Buffer.alloc(4),
  uint16BE(SAMPLINGAR_PER_SEKUND),
  uint16BE(0),
);

const LJUDSPARET = atom(
  "trak",
  atom("tkhd", Buffer.alloc(12), uint32BE(1), Buffer.alloc(68)),
  atom(
    "mdia",
    atom("mdhd", EN_SEKUND, Buffer.alloc(4)),
    hanteraren("soun"),
    atom("minf", atom("stbl", atom("stsd", uint32BE(0), uint32BE(1), MP4A))),
  ),
);

/** Taggarna ligger i `moov`, efter ljudet i `mdat`. */
const m4a: Byggaren = ({ egen, genrenummer }, ljudbyte) =>
  Buffer.concat([
    atom("ftyp", Buffer.from("M4A \0\0\0\0M4A isom", "latin1")),
    atom("mdat", Buffer.alloc(ljudbyte)),
    atom(
      "moov",
      atom("mvhd", EN_SEKUND, Buffer.alloc(80)),
      LJUDSPARET,
      omDenFinns(egen, (falten) =>
        atom("udta", atom("meta", Buffer.alloc(4), hanteraren("mdir"), ilst(falten, genrenummer))),
      ),
    ),
  ]);

const BYGGARNA: Readonly<Record<Ljudformat, Byggaren>> = { mp3, flac, m4a, aac, aiff, wav, ogg };

/** En påhittad ljudfil i minnet: tystnad med taggarna som anges. */
export const ljudfil = (format: Ljudformat, filen: Ljudfilen = {}): Buffer =>
  Buffer.concat([
    BYGGARNA[format](filen, filen.ljudbyte ?? LJUDBYTE),
    omDenFinns(filen.id3v1, id3v1),
  ]);

/** Alla ljudformat i specen. */
export const LJUDFORMATEN = Object.keys(BYGGARNA) as readonly Ljudformat[];
