// Röktestets steg i testmiljöns delade enhet (specs/001-arbetssatt/research/R23, punkt 1, 6 och
// 7). tests/rok/ kör dem mot Drive, och tests/integration/rok/ mot en falsk Drive utan nät.
import { createHash } from "node:crypto";

import {
  hittaMappen,
  laddaUpp,
  laggIPapperskorgen,
  lasFilen,
  Roktestfel,
  type Atkomsten,
  type FilenIDrive,
} from "./drive.ts";

const OSORTERAT = "Osorterat";
const SORTERAT = "Sorterat";
const SAMPLINGAR_PER_SEKUND = 8_000;
const BYTE_PER_SAMPLING = 2;

/** Beviset som blir en publik artefakt. Inga id (R23 punkt 7). */
export interface Bevis {
  readonly filnamn: string;
  /** Mappen som filen låg i enligt Drive, eller null när det inte var Osorterat eller inte lästes. */
  readonly mapp: string | null;
  /** Null när filen inte lästes. */
  readonly md5Stammer: boolean | null;
  readonly tid: string;
  readonly utfall: "godkänt" | "underkänt";
}

export interface Resultatet {
  readonly bevis: Bevis;
  readonly felen: readonly Roktestfel[];
}

type Iakttagelsen = Pick<Bevis, "mapp" | "md5Stammer">;

const INTE_LAST: Iakttagelsen = { mapp: null, md5Stammer: null };

/** En sekunds tystnad som WAV: PCM, en kanal och 16 bitar. */
export const tystWav = (): Buffer => {
  const ljudet = Buffer.alloc(SAMPLINGAR_PER_SEKUND * BYTE_PER_SAMPLING);
  const huvudet = Buffer.alloc(44);
  huvudet.write("RIFF", 0, "ascii");
  huvudet.writeUInt32LE(36 + ljudet.length, 4);
  huvudet.write("WAVEfmt ", 8, "ascii");
  huvudet.writeUInt32LE(16, 16);
  huvudet.writeUInt16LE(1, 20);
  huvudet.writeUInt16LE(1, 22);
  huvudet.writeUInt32LE(SAMPLINGAR_PER_SEKUND, 24);
  huvudet.writeUInt32LE(SAMPLINGAR_PER_SEKUND * BYTE_PER_SAMPLING, 28);
  huvudet.writeUInt16LE(BYTE_PER_SAMPLING, 32);
  huvudet.writeUInt16LE(BYTE_PER_SAMPLING * 8, 34);
  huvudet.write("data", 36, "ascii");
  huvudet.writeUInt32LE(ljudet.length, 40);
  return Buffer.concat([huvudet, ljudet]);
};

const somRoktestfel = (fel: unknown): Roktestfel =>
  fel instanceof Roktestfel ? fel : new Roktestfel("okänt", "ett oväntat fel i röktestet");

/** Kör steget och samlar felet, så att städningen körs också när en kontroll fallerar. */
const forsok = async <T>(felen: Roktestfel[], steget: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await steget();
  } catch (fel) {
    felen.push(somRoktestfel(fel));
    return undefined;
  }
};

/** Id för Osorterat, när både Osorterat och Sorterat finns i enhetens rot. */
const kontrolleraMapparna = async (atkomsten: Atkomsten): Promise<string> => {
  const osorterat = await hittaMappen(atkomsten, OSORTERAT);
  await hittaMappen(atkomsten, SORTERAT);
  return osorterat;
};

const iaktta = (filen: FilenIDrive, osorterat: string, innehall: Buffer): Iakttagelsen => ({
  mapp: filen.parents?.includes(osorterat) === true ? OSORTERAT : null,
  md5Stammer: filen.md5Checksum === createHash("md5").update(innehall).digest("hex"),
});

const avvikelserna = ({ mapp, md5Stammer }: Iakttagelsen): Roktestfel[] => [
  ...(mapp === null
    ? [new Roktestfel("kontrollera mappen", `filen ligger inte i ${OSORTERAT}`)]
    : []),
  ...(md5Stammer === true ? [] : [new Roktestfel("kontrollera MD5", "MD5 stämmer inte")]),
];

/** Lägger filen i Osorterat, läser den ur Drive och lägger den till sist i papperskorgen. */
const provaFilen = async (
  atkomsten: Atkomsten,
  filnamn: string,
  felen: Roktestfel[],
): Promise<Iakttagelsen> => {
  const innehall = tystWav();
  const osorterat = await kontrolleraMapparna(atkomsten);
  const id = await laddaUpp(atkomsten, { namn: filnamn, mappId: osorterat, innehall });
  const filen = await forsok(felen, () => lasFilen(atkomsten, id));
  const iakttagelsen = filen === undefined ? INTE_LAST : iaktta(filen, osorterat, innehall);
  felen.push(...(filen === undefined ? [] : avvikelserna(iakttagelsen)));
  await forsok(felen, () => laggIPapperskorgen(atkomsten, id));
  return iakttagelsen;
};

/** Kör hela röktestet. Kastar aldrig, så att beviset kan sparas också när det är rött. */
export const korRoktestet = async (
  atkomsten: Atkomsten,
  { filnamn, nu }: { readonly filnamn: string; readonly nu: () => Date },
): Promise<Resultatet> => {
  const felen: Roktestfel[] = [];
  const iakttagelsen =
    (await forsok(felen, () => provaFilen(atkomsten, filnamn, felen))) ?? INTE_LAST;
  const utfall = felen.length === 0 ? "godkänt" : "underkänt";
  return { bevis: { filnamn, ...iakttagelsen, tid: nu().toISOString(), utfall }, felen };
};
