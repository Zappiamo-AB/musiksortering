// Den delade enheten i Google Drive, med Drives API v3 (R15 punkt 6 och R16 punkt 3, 6 och 7 i
// specs/002-sortering). Adaptern har än så länge bara anrop som läser.
import { auth, drive, type drive_v3 } from "@googleapis/drive";

import type { Musikfil } from "../doman/musikfil.ts";
import { Drivefel, type Driftlogg, type DriveLasbar } from "../tillampning/portar.ts";

export interface Drivemiljo {
  /** Den delade enhetens id. */
  readonly enhet: string;
  readonly klient: drive_v3.Drive;
  readonly vanta: (millisekunder: number) => Promise<void>;
  readonly driftlogg: Pick<Driftlogg, "omforsok">;
}

/** Gör anropet, och gör om det enligt R16 punkt 6. Kastar bara Drivefel. */
type Anropa = <Svaret>(anrop: string, gor: () => Promise<Svaret>) => Promise<Svaret>;

/** Bara läsning, så att en provkörning inte ber om mer än den behöver. */
const LASRATTEN = "https://www.googleapis.com/auth/drive.readonly";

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
export const skapaDriveklient = (): drive_v3.Drive =>
  drive({ version: "v3", auth: new auth.Compute({ scopes: [LASRATTEN] }) });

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

/** Om anropet ska göras om. Utan status kom inget svar. */
const gorsOm = (status: number | undefined, felet: Klientfelet): boolean =>
  status === undefined ||
  status === 429 ||
  status >= 500 ||
  (status === 403 && arKvotenSlut(felet));

/** Väntan före omförsöket: 1, 2, 4, 8, 16 och 32 sekunder, plus upp till en sekund slump. */
const vantanFore = (forsok: number): number =>
  FORSTA_VANTAN_MS * 2 ** (forsok - 1) + Math.random() * STORSTA_SLUMPEN_MS;

const skapaAnropa =
  ({ vanta, driftlogg }: Pick<Drivemiljo, "vanta" | "driftlogg">): Anropa =>
  async (anrop, gor) => {
    for (let forsok = 1; ; forsok += 1) {
      try {
        return await gor();
      } catch (felet) {
        const klientfelet = felet as Klientfelet;
        const status = klientfelet.response?.status;
        if (forsok > FLEST_OMFORSOK || !gorsOm(status, klientfelet)) {
          // Klientens fel har adressen med id och svarets text, så det följer inte med.
          throw new Drivefel({ anrop, status });
        }
        driftlogg.omforsok({ anrop, status, forsok });
        await vanta(vantanFore(forsok));
      }
    }
  };

/** Ett fält som Drive alltid har. Saknas det går filen inte att bedöma. */
const kravt = (varde: string | null | undefined): string => {
  if (varde === null || varde === undefined) {
    throw new Drivefel({ anrop: "files.list" });
  }
  return varde;
};

const musikfilen = (fil: drive_v3.Schema$File): Musikfil => ({
  id: kravt(fil.id),
  namn: kravt(fil.name),
  mimeTyp: kravt(fil.mimeType),
  // Drive utelämnar föräldern när kontot inte når mappen. Filen ligger då inte i någon av våra.
  foralder: fil.parents?.[0] ?? "",
  md5: fil.md5Checksum ?? null,
  storlek: Number(fil.size ?? 0),
  skapad: new Date(kravt(fil.createdTime)),
  andrad: new Date(kravt(fil.modifiedTime)),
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
        filerna.push(...files.map(musikfilen));
        sidan = nextPageToken ?? undefined;
      } while (sidan !== undefined);
      return filerna;
    },

    lasIntervall: (id, start, slut) =>
      anropa("files.get", async () => {
        const { data } = await klient.files.get(
          { fileId: id, alt: "media", supportsAllDrives: true },
          {
            ...ANROPETS_INSTALLNINGAR,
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
      }),
  };
};
