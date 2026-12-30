// Röktestets steg i testmiljön (specs/001-arbetssatt/research/R23, punkt 1, 6 och 7, och
// specs/002-sortering/research/R24, punkt 8 och 12): filen i den delade enheten, körningarna av jobbet,
// platsen i Sorterat och posterna i loggen. tests/rok/ kör dem mot testmiljön, och
// tests/integration/rok/ mot en falsk Drive och ett falskt moln utan nät.
import { createHash } from "node:crypto";

import { Roktestfel } from "./anrop.ts";
import {
  hittaMappen,
  laddaUpp,
  laggIPapperskorgen,
  lasFilen,
  lasSokvagen,
  type Atkomsten,
  type FilenIDrive,
  type NyFil,
} from "./drive.ts";
import { ljudfil } from "./ljudfiler.ts";
import { korJobbet, lasPosterna, type Korningen, type Molnet, type Posterna } from "./moln.ts";

const OSORTERAT = "Osorterat";
const SORTERAT = "Sorterat";
/** Genretaggen har en regel i config/sortering/genrer.json, som ger genren House/Electro. */
const GENRETAGGEN = "1 HOUSE ELECTRO";
const GENREMAPPEN = `${SORTERAT}/House/Electro`;
/** Samma påhittade artist varje gång. */
const ARTISTEN = "Ture Turbot";
/** Mapparna som får synas i beviset. */
const KANDA_MAPPAR = [GENREMAPPEN, OSORTERAT, "Manuell hantering", "Dubbletter"];
/** Filen är så gammal att jobbet tar den direkt (FR-002a). */
const FILENS_ALDER_MS = 600_000;
/** Från uppladdningen till den första körningen, så att filen hinner synas i Drives listning (R16). */
const FORE_FORSTA_KORNINGEN_MS = 60_000;
const HOGST_ANTAL_KORNINGAR = 3;
const MELLAN_KORNINGARNA_MS = 30_000;
/** Så mycket av väntan ska återstå när en ny körning startar. */
const KORNINGEN_BEHOVER_MS = 80_000;
/** All väntan avbryts då, räknat från testets start. Väntan före den första körningen ingår. */
const VANTAN_SENAST_MS = 270_000;

/** Beviset som blir en publik artefakt. Inga id (R23 punkt 7). */
export interface Bevis {
  /** Namnet i Osorterat. */
  readonly filnamn: string;
  /**
   * Mappen som filen låg i efter den sista körningen, eller null när det var en annan än
   * genremappen, Osorterat, Manuell hantering och Dubbletter, eller när filen inte lästes.
   */
  readonly mapp: string | null;
  /** Null när filen inte lästes. */
  readonly md5Stammer: boolean | null;
  /** Null när filen inte lästes. */
  readonly andringsdatumStammer: boolean | null;
  /** Den sista körningens utfall, eller null när den inte startades eller inte blev klar i tid. */
  readonly jobb: "lyckad" | "misslyckad" | null;
  /** Om driftposterna för start och slut fanns, eller null när de inte lästes. */
  readonly driftposter: boolean | null;
  /** Om revisionsraden för filen fanns och stämde, eller null när posterna inte lästes. */
  readonly revisionsrad: boolean | null;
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

type Filiakttagelsen = Pick<Bevis, "mapp" | "md5Stammer" | "andringsdatumStammer">;
type Postiakttagelsen = Pick<Bevis, "driftposter" | "revisionsrad">;
type Iakttagelsen = Filiakttagelsen & Postiakttagelsen & Pick<Bevis, "jobb">;

const INTE_LAST: Filiakttagelsen = { mapp: null, md5Stammer: null, andringsdatumStammer: null };
const INGA_POSTER: Postiakttagelsen = { driftposter: null, revisionsrad: null };
const INGENTING: Iakttagelsen = { ...INTE_LAST, ...INGA_POSTER, jobb: null };

/** Filen som är uppladdad, och det som stegen efter uppladdningen behöver. */
interface Provet {
  readonly uppdraget: Uppdraget;
  readonly filen: NyFil;
  readonly titel: string;
  readonly id: string;
  /** All väntan avbryts då, i millisekunder sedan 1970. */
  readonly sistaTiden: number;
  readonly felen: Roktestfel[];
}

/** En körning som är klar, och filen som den lästes efteråt, eller undefined när den inte lästes. */
interface Utfallet {
  readonly korningen: Korningen;
  readonly filen: FilenIDrive | undefined;
}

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

/** Titeln är unik för varje körning av röktestet, så att en fil som blev kvar inte ger en krock. */
const titelnUr = (filnamn: string): string => filnamn.replace(/\.wav$/, "");

const namnetISorterat = ({ titel }: Provet): string => `${ARTISTEN} - ${titel}.wav`;

const nuMs = ({ molnet }: Uppdraget): number => molnet.klocka.nu().getTime();

/** Om jobbet ska köras igen: filen ligger kvar i Osorterat, och körningar och tid återstår. */
const skaKorasIgen = (
  { uppdraget, filen, sistaTiden }: Provet,
  iDrive: FilenIDrive | undefined,
  nummer: number,
): boolean => {
  const liggerKvar = iDrive?.parents?.includes(filen.mappId) === true;
  const hinner = nuMs(uppdraget) + MELLAN_KORNINGARNA_MS + KORNINGEN_BEHOVER_MS <= sistaTiden;
  return liggerKvar && nummer < HOGST_ANTAL_KORNINGAR && hinner;
};

/**
 * Kör jobbet tills filen har lämnat Osorterat, eftersom en ny fil kan saknas i Drives listning i
 * någon minut (R16). En misslyckad körning avslutar direkt.
 */
const sortera = async (provet: Provet, nummer = 1): Promise<Utfallet> => {
  const { uppdraget, id, sistaTiden, felen } = provet;
  const korningen = await korJobbet(uppdraget.molnet, sistaTiden);
  if (!korningen.lyckad) {
    return { korningen, filen: undefined };
  }
  const filen = await forsok(felen, () => lasFilen(uppdraget.drive, id, sistaTiden));
  if (!skaKorasIgen(provet, filen, nummer)) {
    return { korningen, filen };
  }
  await uppdraget.molnet.klocka.vanta(MELLAN_KORNINGARNA_MS);
  return sortera(provet, nummer + 1);
};

/** Väntar efter uppladdningen och kör sedan jobbet. */
const vantaOchSortera = async (provet: Provet): Promise<Utfallet> => {
  await provet.uppdraget.molnet.klocka.vanta(FORE_FORSTA_KORNINGEN_MS);
  return sortera(provet);
};

/** Ett fel för varje kontroll av filen som inte håller. */
const avvikelserna = (
  { mapp, md5Stammer, andringsdatumStammer }: Filiakttagelsen,
  namnetStammer: boolean,
): Roktestfel[] =>
  [
    {
      haller: mapp === GENREMAPPEN,
      fel: new Roktestfel("kontrollera platsen", `filen ligger inte i ${GENREMAPPEN}`),
    },
    {
      haller: namnetStammer,
      fel: new Roktestfel("kontrollera platsen", "filnamnet stämmer inte"),
    },
    {
      haller: md5Stammer === true,
      fel: new Roktestfel("kontrollera MD5", "MD5 stämmer inte"),
    },
    {
      haller: andringsdatumStammer === true,
      fel: new Roktestfel("kontrollera ändringsdatumet", "ändringsdatumet stämmer inte"),
    },
  ].flatMap(({ haller, fel }) => (haller ? [] : [fel]));

/** Jämför filen med den som laddades upp. Namnet kontrolleras bara när filen är flyttad. */
const provaFilen = async (provet: Provet, iDrive: FilenIDrive): Promise<Filiakttagelsen> => {
  const { uppdraget, filen, sistaTiden, felen } = provet;
  const sokvagen = await lasSokvagen(uppdraget.drive, iDrive, sistaTiden);
  const iakttagelsen = {
    mapp: KANDA_MAPPAR.find((mappen) => mappen === sokvagen) ?? null,
    md5Stammer: iDrive.md5Checksum === createHash("md5").update(filen.innehall).digest("hex"),
    andringsdatumStammer: Date.parse(iDrive.modifiedTime ?? "") === filen.tid.getTime(),
  };
  const namnetStammer =
    iakttagelsen.mapp !== GENREMAPPEN || iDrive.name === namnetISorterat(provet);
  felen.push(...avvikelserna(iakttagelsen, namnetStammer));
  return iakttagelsen;
};

const posternasFel = ({ driftposter, revisionsrad }: Posterna): Roktestfel[] => [
  ...(driftposter
    ? []
    : [new Roktestfel("läsa posterna", "start och slut med slutkod 0 fanns inte i tid")]),
  ...(revisionsrad ? [] : [new Roktestfel("läsa posterna", "rätt revisionsrad fanns inte i tid")]),
];

/** Läser körningens driftposter och revisionsraden som filen ska ha (contracts/revisionslogg.md). */
const provaPosterna = async (provet: Provet, korningen: Korningen): Promise<Posterna> => {
  const { uppdraget, filen, titel, id, sistaTiden, felen } = provet;
  const raden = {
    prov: false,
    handelse: "flytt",
    status: "klar",
    filId: id,
    namnFore: filen.namn,
    namnEfter: namnetISorterat(provet),
    mappFore: OSORTERAT,
    mappEfter: GENREMAPPEN,
    taggar: { genre: GENRETAGGEN, artist: ARTISTEN, titel },
  };
  const posterna = await lasPosterna(uppdraget.molnet, korningen, raden, sistaTiden);
  felen.push(...posternasFel(posterna));
  return posterna;
};

/** Väntar, kör jobbet och kontrollerar filen och posterna. De läses bara när körningen lyckades. */
const provaSorteringen = async (provet: Provet): Promise<Iakttagelsen> => {
  const { felen } = provet;
  const utfallet = await forsok(felen, () => vantaOchSortera(provet));
  if (utfallet === undefined) {
    return INGENTING;
  }
  const { korningen, filen } = utfallet;
  if (!korningen.lyckad) {
    felen.push(new Roktestfel("köra jobbet", "körningen lyckades inte"));
    return { ...INGENTING, jobb: "misslyckad" };
  }
  const iakttagen = filen && (await forsok(felen, () => provaFilen(provet, filen)));
  const posterna = await forsok(felen, () => provaPosterna(provet, korningen));
  return { ...(iakttagen ?? INTE_LAST), ...(posterna ?? INGA_POSTER), jobb: "lyckad" };
};

/** Lägger filen i Osorterat, väntar, låter jobbet sortera den och lägger den till sist i papperskorgen. */
const provaKedjan = async (uppdraget: Uppdraget, felen: Roktestfel[]): Promise<Iakttagelsen> => {
  const { drive, filnamn } = uppdraget;
  const starten = nuMs(uppdraget);
  const titel = titelnUr(filnamn);
  const filen: NyFil = {
    namn: filnamn,
    mappId: await kontrolleraMapparna(drive),
    innehall: ljudfil("wav", { egen: { genre: GENRETAGGEN, artist: ARTISTEN, titel } }),
    tid: new Date(starten - FILENS_ALDER_MS),
  };
  const id = await laddaUpp(drive, filen);
  const sistaTiden = starten + VANTAN_SENAST_MS;
  const iakttagelsen = await provaSorteringen({ uppdraget, filen, titel, id, sistaTiden, felen });
  await forsok(felen, () => laggIPapperskorgen(drive, id));
  return iakttagelsen;
};

/** Kör hela röktestet. Kastar aldrig, så att beviset kan sparas också när det är rött. */
export const korRoktestet = async (uppdraget: Uppdraget): Promise<Resultatet> => {
  const felen: Roktestfel[] = [];
  const iakttagelsen = (await forsok(felen, () => provaKedjan(uppdraget, felen))) ?? INGENTING;
  const { filnamn, molnet } = uppdraget;
  const tid = molnet.klocka.nu().toISOString();
  const utfall = felen.length === 0 ? "godkänt" : "underkänt";
  return { bevis: { filnamn, ...iakttagelsen, tid, utfall }, felen };
};
