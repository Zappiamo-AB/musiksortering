// Röktestets steg i testmiljön (specs/001-arbetssatt/research/R23, punkt 1, 6 och 7, och
// specs/002-sortering/research/R24, punkt 8): filen i den delade enheten och körningen av jobbet.
// tests/rok/ kör dem mot testmiljön, och tests/integration/rok/ mot en falsk Drive och ett falskt
// moln utan nät.
import { createHash } from "node:crypto";

import { Roktestfel } from "./anrop.ts";
import {
  hittaMappen,
  laddaUpp,
  laggIPapperskorgen,
  lasFilen,
  type Atkomsten,
  type FilenIDrive,
} from "./drive.ts";
import { driftposternaFinns, korJobbet, type Molnet } from "./moln.ts";

const OSORTERAT = "Osorterat";
const SORTERAT = "Sorterat";
const SAMPLINGAR_PER_SEKUND = 8_000;
const BYTE_PER_SAMPLING = 2;
/** Väntan på jobbet och posterna avbryts då, räknat från testets start (R24 punkt 8 i spec 002). */
const VANTAN_SENAST_MS = 90_000;

/** Beviset som blir en publik artefakt. Inga id (R23 punkt 7). */
export interface Bevis {
  readonly filnamn: string;
  /** Mappen som filen låg i enligt Drive, eller null när det inte var Osorterat eller inte lästes. */
  readonly mapp: string | null;
  /** Null när filen inte lästes. */
  readonly md5Stammer: boolean | null;
  /** Jobbets utfall, eller null när körningen inte startades eller inte blev klar i tid. */
  readonly jobb: "lyckad" | "misslyckad" | null;
  /** Om driftposterna för start och slut fanns, eller null när de inte lästes. */
  readonly driftposter: boolean | null;
  readonly tid: string;
  readonly utfall: "godkänt" | "underkänt";
}

export interface Resultatet {
  readonly bevis: Bevis;
  readonly felen: readonly Roktestfel[];
}

export interface Uppdraget {
  readonly drive: Atkomsten;
  readonly molnet: Molnet;
  readonly filnamn: string;
}

type Filiakttagelsen = Pick<Bevis, "mapp" | "md5Stammer">;
type Jobbiakttagelsen = Pick<Bevis, "jobb" | "driftposter">;

const INTE_LAST: Filiakttagelsen = { mapp: null, md5Stammer: null };
const INGET_JOBB: Jobbiakttagelsen = { jobb: null, driftposter: null };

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

const iaktta = (filen: FilenIDrive, osorterat: string, innehall: Buffer): Filiakttagelsen => ({
  mapp: filen.parents?.includes(osorterat) === true ? OSORTERAT : null,
  md5Stammer: filen.md5Checksum === createHash("md5").update(innehall).digest("hex"),
});

const avvikelserna = ({ mapp, md5Stammer }: Filiakttagelsen): Roktestfel[] => [
  ...(mapp === null
    ? [new Roktestfel("kontrollera mappen", `filen ligger inte i ${OSORTERAT}`)]
    : []),
  ...(md5Stammer === true ? [] : [new Roktestfel("kontrollera MD5", "MD5 stämmer inte")]),
];

/** Kör jobbet och läser driftposterna för körningen. Posterna läses bara när körningen lyckades. */
const provaJobbet = async (
  molnet: Molnet,
  sistaTiden: number,
  felen: Roktestfel[],
): Promise<Jobbiakttagelsen> => {
  const korningen = await forsok(felen, () => korJobbet(molnet, sistaTiden));
  if (korningen === undefined) {
    return INGET_JOBB;
  }
  if (!korningen.lyckad) {
    felen.push(new Roktestfel("köra jobbet", "körningen lyckades inte"));
    return { jobb: "misslyckad", driftposter: null };
  }
  const finns = await forsok(felen, () => driftposternaFinns(molnet, korningen.namn, sistaTiden));
  if (finns === false) {
    felen.push(
      new Roktestfel("läsa driftposterna", "start och slut med slutkod 0 fanns inte i tid"),
    );
  }
  return { jobb: "lyckad", driftposter: finns ?? null };
};

/** Lägger filen i Osorterat, kör jobbet och lägger till sist filen i papperskorgen. */
const provaKedjan = async (
  { drive, molnet, filnamn }: Uppdraget,
  felen: Roktestfel[],
): Promise<Filiakttagelsen & Jobbiakttagelsen> => {
  const sistaTiden = molnet.klocka.nu().getTime() + VANTAN_SENAST_MS;
  const innehall = tystWav();
  const osorterat = await kontrolleraMapparna(drive);
  const id = await laddaUpp(drive, { namn: filnamn, mappId: osorterat, innehall });
  const filen = await forsok(felen, () => lasFilen(drive, id));
  const iakttagelsen = filen === undefined ? INTE_LAST : iaktta(filen, osorterat, innehall);
  felen.push(...(filen === undefined ? [] : avvikelserna(iakttagelsen)));
  const jobbet = await provaJobbet(molnet, sistaTiden, felen);
  await forsok(felen, () => laggIPapperskorgen(drive, id));
  return { ...iakttagelsen, ...jobbet };
};

/** Kör hela röktestet. Kastar aldrig, så att beviset kan sparas också när det är rött. */
export const korRoktestet = async (uppdraget: Uppdraget): Promise<Resultatet> => {
  const felen: Roktestfel[] = [];
  const iakttagelsen = (await forsok(felen, () => provaKedjan(uppdraget, felen))) ?? {
    ...INTE_LAST,
    ...INGET_JOBB,
  };
  const { filnamn, molnet } = uppdraget;
  const tid = molnet.klocka.nu().toISOString();
  const utfall = felen.length === 0 ? "godkänt" : "underkänt";
  return { bevis: { filnamn, ...iakttagelsen, tid, utfall }, felen };
};
