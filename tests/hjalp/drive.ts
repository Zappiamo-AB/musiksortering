// Röktestets anrop till Drive med fetch (specs/001-arbetssatt/research/R23, punkt 1, 6, 7 och 8).
//
// Loggen är publik. Ett fel visar därför bara steget och HTTP-statusen, aldrig ett id, adressen
// till anropet eller svarets text, och det bär inte med sig det ursprungliga felet.

const FILERNA = "https://www.googleapis.com/drive/v3/files";
const UPPLADDNINGEN = "https://www.googleapis.com/upload/drive/v3/files";
const MAPPTYPEN = "application/vnd.google-apps.folder";
const GRANSEN = "roktest-granslinje";
/** Högst så här länge väntar ett anrop, så att städningen hinner före testets tidsgräns. */
const ANROPETS_GRANS_MS = 15_000;

export type Hamta = (adress: string, installningar: RequestInit) => Promise<Response>;

export interface Atkomsten {
  readonly token: string;
  readonly enhet: string;
  readonly hamta: Hamta;
}

export interface NyFil {
  readonly namn: string;
  readonly mappId: string;
  readonly innehall: Buffer;
}

export interface FilenIDrive {
  readonly parents?: readonly string[];
  readonly md5Checksum?: string;
}

interface Anrop {
  readonly steg: string;
  readonly adress: string;
  readonly fraga: Readonly<Record<string, string>>;
  /** Utan ändring är anropet en läsning med GET. */
  readonly andring?: {
    readonly method: "POST" | "PATCH";
    readonly typ: string;
    readonly body: string | Buffer<ArrayBuffer>;
  };
}

/** Ett fel som går att visa publikt: steget och orsaken, utan id, adress eller svarstext. */
export class Roktestfel extends Error {
  constructor(steg: string, orsak: string) {
    super(`Röktestet fallerade i steget "${steg}": ${orsak}`);
    this.name = "Roktestfel";
  }
}

/** Statusen och den lästa kroppen, eller undefined när svaret uteblev eller inte gick att läsa. */
const lasSvaret = async (
  svaret: Promise<Response>,
): Promise<{ readonly status: number; readonly kropp: unknown } | undefined> => {
  try {
    const svar = await svaret;
    return { status: svar.status, kropp: svar.ok ? await svar.json() : undefined };
  } catch {
    return undefined;
  }
};

const anropa = async ({ token, hamta }: Atkomsten, anrop: Anrop): Promise<unknown> => {
  const fragan = new URLSearchParams({ supportsAllDrives: "true", ...anrop.fraga });
  const { typ, ...andringen } = anrop.andring ?? {};
  const svar = await lasSvaret(
    hamta(`${anrop.adress}?${fragan.toString()}`, {
      ...andringen,
      headers: {
        authorization: `Bearer ${token}`,
        ...(typ === undefined ? {} : { "content-type": typ }),
      },
      signal: AbortSignal.timeout(ANROPETS_GRANS_MS),
    }),
  );
  if (svar === undefined) {
    throw new Roktestfel(anrop.steg, "inget läsbart svar från Drive");
  }
  if (svar.kropp === undefined) {
    throw new Roktestfel(anrop.steg, `HTTP ${String(svar.status)}`);
  }
  return svar.kropp;
};

/** Kroppen för uploadType=multipart: filens uppgifter som JSON och sedan innehållet. */
const flerdelad = ({ namn, mappId, innehall }: NyFil): Buffer<ArrayBuffer> =>
  Buffer.concat([
    Buffer.from(
      `--${GRANSEN}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify({ name: namn, parents: [mappId] })}\r\n` +
        `--${GRANSEN}\r\ncontent-type: audio/wav\r\n\r\n`,
    ),
    innehall,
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

export const lasFilen = async (atkomsten: Atkomsten, id: string): Promise<FilenIDrive> =>
  (await anropa(atkomsten, {
    steg: "läsa filen",
    adress: `${FILERNA}/${id}`,
    fraga: { fields: "parents,md5Checksum" },
  })) as FilenIDrive;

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
