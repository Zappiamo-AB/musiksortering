// Röktestets anrop till Drive med fetch (specs/001-arbetssatt/research/R23, punkt 1, 6, 7 och 8,
// och specs/002-sortering/research/R24, punkt 12).

import { anropetsGrans, lasKroppen, Roktestfel, type Hamta, type Klockan } from "./anrop.ts";

const FILERNA = "https://www.googleapis.com/drive/v3/files";
const UPPLADDNINGEN = "https://www.googleapis.com/upload/drive/v3/files";
const MAPPTYPEN = "application/vnd.google-apps.folder";
const GRANSEN = "roktest-granslinje";
/** Mapparna i den längsta sökvägen under enhetens rot, `Sorterat/<genre>/<artist>`. */
const SOKVAGENS_DJUP = 3;

export interface Atkomsten {
  readonly token: string;
  readonly enhet: string;
  readonly hamta: Hamta;
  readonly klocka: Klockan;
}

export interface NyFil {
  readonly namn: string;
  readonly mappId: string;
  readonly innehall: Buffer;
  /** Blir filens createdTime och modifiedTime. */
  readonly tid: Date;
}

export interface FilenIDrive {
  readonly name?: string;
  readonly parents?: readonly string[];
  readonly md5Checksum?: string;
  readonly modifiedTime?: string;
}

interface Anrop {
  readonly steg: string;
  readonly adress: string;
  readonly fraga: Readonly<Record<string, string>>;
  /** Anropet avbryts senast då, i millisekunder sedan 1970, och annars efter 15 sekunder. */
  readonly senast?: number;
  /** Utan ändring är anropet en läsning med GET. */
  readonly andring?: {
    readonly method: "POST" | "PATCH";
    readonly typ: string;
    readonly body: string | Buffer<ArrayBuffer>;
  };
}

const anropa = ({ token, hamta, klocka }: Atkomsten, anrop: Anrop): Promise<unknown> => {
  const fragan = new URLSearchParams({ supportsAllDrives: "true", ...anrop.fraga });
  const { typ, ...andringen } = anrop.andring ?? {};
  const svaret = hamta(`${anrop.adress}?${fragan.toString()}`, {
    ...andringen,
    headers: {
      authorization: `Bearer ${token}`,
      ...(typ === undefined ? {} : { "content-type": typ }),
    },
    signal: anropetsGrans(klocka, anrop.senast),
  });
  return lasKroppen({ steg: anrop.steg, tjanst: "Drive" }, svaret);
};

/** Filens uppgifter vid uppladdningen. */
const uppgifterna = ({ namn, mappId, tid }: NyFil): object => ({
  name: namn,
  parents: [mappId],
  createdTime: tid.toISOString(),
  modifiedTime: tid.toISOString(),
});

/** Kroppen för uploadType=multipart: filens uppgifter som JSON och sedan innehållet. */
const flerdelad = (filen: NyFil): Buffer<ArrayBuffer> =>
  Buffer.concat([
    Buffer.from(
      `--${GRANSEN}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(uppgifterna(filen))}\r\n` +
        `--${GRANSEN}\r\ncontent-type: audio/wav\r\n\r\n`,
    ),
    filen.innehall,
    Buffer.from(`\r\n--${GRANSEN}--\r\n`),
  ]);

/** Id för mappen med namnet i roten av den delade enheten. */
export const hittaMappen = async (atkomsten: Atkomsten, namn: string): Promise<string> => {
  const steg = `hitta mappen ${namn}`;
  const svar = (await anropa(atkomsten, {
    steg,
    adress: FILERNA,
    fraga: {
      corpora: "drive",
      driveId: atkomsten.enhet,
      includeItemsFromAllDrives: "true",
      q: `'${atkomsten.enhet}' in parents and name = '${namn}' and mimeType = '${MAPPTYPEN}' and trashed = false`,
      fields: "files(id)",
    },
  })) as { readonly files?: readonly { readonly id: string }[] };
  const mappen = svar.files?.[0];
  if (mappen === undefined) {
    throw new Roktestfel(steg, "mappen finns inte i enhetens rot");
  }
  return mappen.id;
};

/** Laddar upp filen och svarar med dess id. */
export const laddaUpp = async (atkomsten: Atkomsten, filen: NyFil): Promise<string> => {
  const svar = (await anropa(atkomsten, {
    steg: "ladda upp filen",
    adress: UPPLADDNINGEN,
    fraga: { uploadType: "multipart", fields: "id" },
    andring: {
      method: "POST",
      typ: `multipart/related; boundary=${GRANSEN}`,
      body: flerdelad(filen),
    },
  })) as { readonly id: string };
  return svar.id;
};

/** Filens uppgifter. Läsningen avbryts senast då, i millisekunder sedan 1970. */
export const lasFilen = async (
  atkomsten: Atkomsten,
  id: string,
  senast: number,
): Promise<FilenIDrive> =>
  (await anropa(atkomsten, {
    steg: "läsa filen",
    adress: `${FILERNA}/${id}`,
    fraga: { fields: "name,parents,md5Checksum,modifiedTime" },
    senast,
  })) as FilenIDrive;

/**
 * Sökvägen från enhetens rot till mappen som filen ligger i, till exempel `Sorterat/House/Ture Turbot`,
 * eller null när den är djupare än så.
 */
export const lasSokvagen = async (
  atkomsten: Atkomsten,
  { parents }: FilenIDrive,
  senast: number,
): Promise<string | null> => {
  const namnen: string[] = [];
  const arUnderRoten = (id: string | undefined): id is string =>
    id !== undefined && id !== atkomsten.enhet;
  let mappId = parents?.[0];
  while (arUnderRoten(mappId) && namnen.length < SOKVAGENS_DJUP) {
    const mappen = (await anropa(atkomsten, {
      steg: "läsa filens mapp",
      adress: `${FILERNA}/${mappId}`,
      fraga: { fields: "name,parents" },
      senast,
    })) as FilenIDrive;
    namnen.unshift(mappen.name ?? "");
    mappId = mappen.parents?.[0];
  }
  return mappId === atkomsten.enhet ? namnen.join("/") : null;
};

/** Lägger filen i papperskorgen. Röktestet raderar aldrig för gott. */
export const laggIPapperskorgen = async (atkomsten: Atkomsten, id: string): Promise<void> => {
  await anropa(atkomsten, {
    steg: "lägga filen i papperskorgen",
    adress: `${FILERNA}/${id}`,
    fraga: { fields: "id" },
    andring: {
      method: "PATCH",
      typ: "application/json",
      body: JSON.stringify({ trashed: true }),
    },
  });
};
