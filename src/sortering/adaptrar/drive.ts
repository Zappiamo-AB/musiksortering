// Den delade enheten i Google Drive, med Drives API v3 (R15 punkt 6 och R16 punkt 3, 6 och 7 i
// specs/002-sortering). Provkörningen får den läsbara adaptern. Den andra kan också skapa en mapp och
// flytta en fil (R16 punkt 1–4).
import { createHash } from "node:crypto";

import { auth, drive, type drive_v3 } from "@googleapis/drive";

import type { Musikfil } from "../doman/musikfil.ts";
import { Drivefel, type Drive, type Driftlogg, type DriveLasbar } from "../tillampning/portar.ts";

export interface Drivemiljo {
  /** Den delade enhetens id. */
  readonly enhet: string;
  readonly klient: drive_v3.Drive;
  /** Väntar före ett omförsök. Kastar ett fel bara när signalen avbryter väntan. */
  readonly vanta: (millisekunder: number, signal?: AbortSignal) => Promise<void>;
  readonly driftlogg: Pick<Driftlogg, "omforsok">;
}

/**
 * Gör anropet, och gör om det enligt R16 punkt 6. Kastar bara Drivefel. Signalen avbryter både
 * väntan och omförsöken.
 */
type Anropa = <Svaret>(
  anrop: string,
  gor: () => Promise<Svaret>,
  signal?: AbortSignal,
) => Promise<Svaret>;

/** Bara läsning, så att en provkörning inte ber om mer än den behöver. */
const LASRATTEN = "https://www.googleapis.com/auth/drive.readonly";

/** Rätten att ändra, för körningen som flyttar filer. */
const RATTEN_ATT_FLYTTA = "https://www.googleapis.com/auth/drive";

const MAPPTYPEN = "application/vnd.google-apps.folder";

const FALTEN = [
  "id",
  "name",
  "mimeType",
  "parents",
  "md5Checksum",
  "size",
  "createdTime",
  "modifiedTime",
  "trashed",
  "appProperties",
].join(",");

const FLEST_OMFORSOK = 6;
const FORSTA_VANTAN_MS = 1_000;
const STORSTA_SLUMPEN_MS = 1_000;

/** Klientens egna omförsök är avstängda. Utan en gräns väntar ett anrop som aldrig får svar. */
const ANROPETS_INSTALLNINGAR = { retry: false, timeout: 30_000 };

const KVOTSKALEN: readonly unknown[] = ["rateLimitExceeded", "userRateLimitExceeded"];

/** Klienten med jobbets eget konto, ur metadataservern i Cloud Run och utan nyckel (R14 i 001). */
const klientenMedRatten = (ratten: string): drive_v3.Drive =>
  drive({ version: "v3", auth: new auth.Compute({ scopes: [ratten] }) });

export const skapaDriveklient = (): drive_v3.Drive => klientenMedRatten(LASRATTEN);

export const skapaFlyttandeDriveklient = (): drive_v3.Drive => klientenMedRatten(RATTEN_ATT_FLYTTA);

/** Det som läses ur klientens fel. Alla delar kan saknas. */
interface Klientfelet {
  readonly response?: {
    readonly status?: number;
    readonly data?: { readonly error?: { readonly errors?: readonly { reason?: unknown }[] } };
  };
}

/** Om kvoten är slut för stunden. Andra skäl till ett 403 går inte över av sig själva. */
const arKvotenSlut = ({ response }: Klientfelet): boolean => {
  const skalen = response?.data?.error?.errors ?? [];
  return skalen.some(({ reason }) => KVOTSKALEN.includes(reason));
};

/** Om felet kan gå över av sig självt. Utan status kom inget svar. */
const arTillfalligt = (status: number | undefined, felet: Klientfelet): boolean =>
  status === undefined ||
  status === 429 ||
  status >= 500 ||
  (status === 403 && arKvotenSlut(felet));

/** Om anropet ska göras om: felet är tillfälligt, omförsök finns kvar och anropet är inte avbrutet. */
const gorsOm = (felet: Klientfelet, forsok: number, signal: AbortSignal | undefined): boolean =>
  signal?.aborted !== true &&
  forsok <= FLEST_OMFORSOK &&
  arTillfalligt(felet.response?.status, felet);

/** Väntan före omförsöket: 1, 2, 4, 8, 16 och 32 sekunder, plus upp till en sekund slump. */
const vantanFore = (forsok: number): number =>
  FORSTA_VANTAN_MS * 2 ** (forsok - 1) + Math.random() * STORSTA_SLUMPEN_MS;

const skapaAnropa =
  ({ vanta, driftlogg }: Pick<Drivemiljo, "vanta" | "driftlogg">): Anropa =>
  async (anrop, gor, signal) => {
    for (let forsok = 1; ; forsok += 1) {
      try {
        signal?.throwIfAborted();
        return await gor();
      } catch (felet) {
        const klientfelet = felet as Klientfelet;
        const status = klientfelet.response?.status;
        if (!gorsOm(klientfelet, forsok, signal)) {
          // Klientens fel har adressen med id och svarets text, så det följer inte med.
          throw new Drivefel({ anrop, status });
        }
        driftlogg.omforsok({ anrop, status, forsok });
        // En avbruten väntan blir ett Drivefel i nästa varv, som ser signalen.
        await vanta(vantanFore(forsok), signal).catch(() => undefined);
      }
    }
  };

/** Ett fält som Drive alltid har. Saknas det går filen inte att bedöma. */
const kravt = (anrop: string, varde: string | null | undefined): string => {
  if (varde === null || varde === undefined) {
    throw new Drivefel({ anrop });
  }
  return varde;
};

/** Filens uppgifter ur svaret på anropet. */
const musikfilen = (anrop: string, fil: drive_v3.Schema$File): Musikfil => ({
  id: kravt(anrop, fil.id),
  namn: kravt(anrop, fil.name),
  mimeTyp: kravt(anrop, fil.mimeType),
  // Drive utelämnar föräldern när kontot inte når mappen. Filen ligger då inte i någon av våra.
  foralder: fil.parents?.[0] ?? "",
  md5: fil.md5Checksum ?? null,
  storlek: Number(fil.size ?? 0),
  skapad: new Date(kravt(anrop, fil.createdTime)),
  andrad: new Date(kravt(anrop, fil.modifiedTime)),
  markning: fil.appProperties ?? {},
});

export const skapaDriveLasbar = (miljon: Drivemiljo): DriveLasbar => {
  const { enhet, klient } = miljon;
  const anropa = skapaAnropa(miljon);

  const lasSidan = async (sidan: string | undefined): Promise<drive_v3.Schema$FileList> => {
    const fragan = {
      corpora: "drive",
      driveId: enhet,
      includeItemsFromAllDrives: true,
      supportsAllDrives: true,
      q: "trashed = false",
      pageSize: 1_000,
      fields: `nextPageToken,files(${FALTEN})`,
      ...(sidan === undefined ? {} : { pageToken: sidan }),
    };
    const svaret = await anropa("files.list", () =>
      klient.files.list(fragan, ANROPETS_INSTALLNINGAR),
    );
    return svaret.data;
  };

  return {
    lista: async () => {
      const filerna: Musikfil[] = [];
      let sidan: string | undefined;
      do {
        const { files = [], nextPageToken } = await lasSidan(sidan);
        filerna.push(...files.map((fil) => musikfilen("files.list", fil)));
        sidan = nextPageToken ?? undefined;
      } while (sidan !== undefined);
      return filerna;
    },

    lasIntervall: (id, start, slut, signal) =>
      anropa(
        "files.get",
        async () => {
          const { data } = await klient.files.get(
            { fileId: id, alt: "media", supportsAllDrives: true },
            {
              ...ANROPETS_INSTALLNINGAR,
              ...(signal === undefined ? {} : { signal }),
              responseType: "arraybuffer",
              headers: { Range: `bytes=${start.toString()}-${slut.toString()}` },
            },
          );
          // Klientens typ gäller filens uppgifter. Med `alt: "media"` är svaret filens byte.
          const byten = new Uint8Array(data as unknown as ArrayBuffer);
          if (byten.length !== slut - start + 1) {
            // Ett avkortat svar görs om som ett svar som uteblev.
            throw new Error("svaret har inte alla byten");
          }
          return byten;
        },
        signal,
      ),
  };
};

/** Märkningen av en fil i Sorterat. Platsens text ryms inte alltid, därför dess MD5 (R16 punkt 4). */
const markningen = (plats: string): Readonly<Record<string, string>> => ({
  plats: createHash("md5").update(plats, "utf8").digest("hex"),
});

export const skapaDrive = (miljon: Drivemiljo): Drive => {
  const { files } = miljon.klient;
  const anropa = skapaAnropa(miljon);

  return {
    ...skapaDriveLasbar(miljon),

    lasFil: async (id) => {
      const { data } = await anropa("files.get", () =>
        files.get({ fileId: id, supportsAllDrives: true, fields: FALTEN }, ANROPETS_INSTALLNINGAR),
      );
      return data.trashed === true ? null : musikfilen("files.get", data);
    },

    skapaMapp: async ({ namn, foralder }) => {
      const fragan = {
        supportsAllDrives: true,
        fields: "id",
        requestBody: { name: namn, mimeType: MAPPTYPEN, parents: [foralder] },
      };
      const { data } = await anropa("files.create", () =>
        files.create(fragan, ANROPETS_INSTALLNINGAR),
      );
      return kravt("files.create", data.id);
    },

    flytta: async ({ id, fran, till, namn, andrad, plats }) => {
      const fragan = {
        fileId: id,
        addParents: till,
        removeParents: fran,
        supportsAllDrives: true,
        fields: FALTEN,
        requestBody: {
          name: namn,
          // Utan tiden sätter Drive tiden för flytten (FR-005a).
          modifiedTime: andrad.toISOString(),
          ...(plats === undefined ? {} : { appProperties: markningen(plats) }),
        },
      };
      const { data } = await anropa("files.update", () =>
        files.update(fragan, ANROPETS_INSTALLNINGAR),
      );
      return musikfilen("files.update", data);
    },
  };
};
