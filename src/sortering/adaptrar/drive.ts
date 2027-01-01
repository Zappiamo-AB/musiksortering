// Den delade enheten i Google Drive, med Drives API v3 (R15 punkt 6 och R16 punkt 3, 6 och 7 i
// specs/002-sortering). Provkörningen får den läsbara adaptern. Den andra kan också skapa en mapp,
// märka en genremapp och flytta en fil (R16 punkt 1–4 och 6, R26 punkt 5).
import { createHash } from "node:crypto";

import { auth, drive, type drive_v3 } from "@googleapis/drive";

import { GENREMARKNINGEN } from "../doman/genre.ts";
import type { Musikfil } from "../doman/musikfil.ts";
import { Drivefel, type Drive, type DriveLasbar, type Flytt } from "../tillampning/portar.ts";
import {
  arOvisst,
  harSkal,
  skapaAnropa,
  statusenI,
  type Anropa,
  type Anropsmiljo,
} from "./driveanrop.ts";

export interface Drivemiljo extends Anropsmiljo {
  /** Den delade enhetens id. */
  readonly enhet: string;
  readonly klient: drive_v3.Drive;
}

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

/** Klientens egna omförsök är avstängda. Utan en gräns väntar ett anrop som aldrig får svar. */
const ANROPETS_INSTALLNINGAR = { retry: false, timeout: 30_000 };

/** Klienten med jobbets eget konto, ur metadataservern i Cloud Run och utan nyckel (R14 i 001). */
const klientenMedRatten = (ratten: string): drive_v3.Drive =>
  drive({ version: "v3", auth: new auth.Compute({ scopes: [ratten] }) });

export const skapaDriveklient = (): drive_v3.Drive => klientenMedRatten(LASRATTEN);

export const skapaFlyttandeDriveklient = (): drive_v3.Drive => klientenMedRatten(RATTEN_ATT_FLYTTA);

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

/** Flytten som ett enda anrop (R16 punkt 1). */
const flyttfragan = ({ id, fran, till, namn, andrad, plats }: Flytt) => ({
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
});

const skapaLasFil =
  ({ files }: drive_v3.Drive, anropa: Anropa): Drive["lasFil"] =>
  async (id) => {
    const { data } = await anropa("files.get", () =>
      files.get({ fileId: id, supportsAllDrives: true, fields: FALTEN }, ANROPETS_INSTALLNINGAR),
    );
    return data.trashed === true ? null : musikfilen("files.get", data);
  };

/** Id:t hämtas först, så att ett omförsök inte skapar en mapp till (R16 punkt 6). */
const skapaSkapaMapp =
  ({ files }: drive_v3.Drive, anropa: Anropa): Drive["skapaMapp"] =>
  async ({ namn, foralder, skapadGenre = false }) => {
    const { data } = await anropa("files.generateIds", () =>
      files.generateIds({ count: 1, space: "drive", type: "files" }, ANROPETS_INSTALLNINGAR),
    );
    const id = kravt("files.generateIds", data.ids?.[0]);
    const fragan = {
      supportsAllDrives: true,
      fields: "id",
      requestBody: {
        id,
        name: namn,
        mimeType: MAPPTYPEN,
        parents: [foralder],
        ...(skapadGenre ? { appProperties: GENREMARKNINGEN } : {}),
      },
    };
    let arOmforsok = false;
    await anropa("files.create", async () => {
      try {
        await files.create(fragan, ANROPETS_INSTALLNINGAR);
      } catch (felet) {
        // Id:t är taget av mappen som ett tidigare försök skapade fast svaret inte kom fram.
        if (!arOmforsok || !harSkal(felet, ["fileIdInUse"])) {
          arOmforsok = true;
          throw felet;
        }
      }
    });
    return id;
  };

/** Ett omförsök sätter samma märkning igen. Mappens övriga egenskaper är kvar. */
const skapaMarkaSomGenre =
  ({ files }: drive_v3.Drive, anropa: Anropa): Drive["markaSomGenre"] =>
  async (id) => {
    const fragan = {
      fileId: id,
      supportsAllDrives: true,
      fields: "id",
      requestBody: { appProperties: GENREMARKNINGEN },
    };
    await anropa("files.update", () => files.update(fragan, ANROPETS_INSTALLNINGAR));
  };

/**
 * Filens uppgifter när flytten är gjord, eller null när filen ligger kvar. Ligger den någon
 * annanstans är det ett fel, med statusen från felet som gjorde att filen lästes.
 */
const flyttadRedan = (
  filen: Musikfil | null,
  { fran, till, namn }: Flytt,
  felet: unknown,
): Musikfil | null => {
  if (filen?.foralder === till && filen.namn === namn) {
    return filen;
  }
  if (filen?.foralder === fran) {
    return null;
  }
  throw new Drivefel({ anrop: "files.update", status: statusenI(felet) });
};

/** Felet när filen inte ligger i mappen som den skulle flyttas från. */
const arForaldrafelet = (felet: unknown): boolean => harSkal(felet, ["teamDrivesParentLimit"]);

/**
 * Svaret när ett omförsök nekas: filens uppgifter när flytten redan är gjord. Ligger filen kvar kastas
 * ett fel som gör att flytten görs om, som när svaret uteblev.
 */
const svaretTrotsNekandet = async (lasningen: Promise<Musikfil | null>): Promise<Musikfil> => {
  const flyttad = await lasningen;
  if (flyttad === null) {
    throw new Error("flytten nekades fast filen ligger kvar");
  }
  return flyttad;
};

/**
 * Flyttar filen. Efter ett svar som inte säger om flytten är gjord läses filen, så att en gjord flytt
 * inte görs om och en fil som någon annan har flyttat inte rörs (tabellen i R16 punkt 6).
 */
const skapaFlytta =
  ({ files }: drive_v3.Drive, anropa: Anropa, lasFil: Drive["lasFil"]): Drive["flytta"] =>
  async (flytten) => {
    const fragan = flyttfragan(flytten);
    /** Det senaste felet som inte säger om flytten är gjord. */
    let ovisst: { readonly felet: unknown } | null = null;

    const lasEfter = async (felet: unknown): Promise<Musikfil | null> =>
      flyttadRedan(await lasFil(flytten.id), flytten, felet);

    const begarFlytten = async (): Promise<Musikfil> => {
      const { data } = await files.update(fragan, ANROPETS_INSTALLNINGAR);
      return musikfilen("files.update", data);
    };

    const tolkaFelet = (felet: unknown): Promise<Musikfil> => {
      if (ovisst !== null && arForaldrafelet(felet)) {
        return svaretTrotsNekandet(lasEfter(felet));
      }
      if (arOvisst(felet)) {
        ovisst = { felet };
      }
      throw felet;
    };

    return anropa("files.update", async () => {
      const flyttad = ovisst === null ? null : await lasEfter(ovisst.felet);
      return flyttad ?? begarFlytten().catch(tolkaFelet);
    });
  };

export const skapaDrive = (miljon: Drivemiljo): Drive => {
  const { klient } = miljon;
  const anropa = skapaAnropa(miljon);
  const lasFil = skapaLasFil(klient, anropa);

  return {
    ...skapaDriveLasbar(miljon),
    lasFil,
    skapaMapp: skapaSkapaMapp(klient, anropa),
    markaSomGenre: skapaMarkaSomGenre(klient, anropa),
    flytta: skapaFlytta(klient, anropa, lasFil),
  };
};
