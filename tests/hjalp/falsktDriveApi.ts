// Drives API v3 utan nät, för testerna av adaptern för Drive. Den riktiga klienten i
// @googleapis/drive används, med ett falskt `fetch`, så att testerna ser varje anrop som skulle
// ha gått ut, också de som klienten gör om på egen hand.
import { drive, type drive_v3 } from "@googleapis/drive";

import { ENHETEN } from "./driveIMinnet.ts";

type Hamta = typeof fetch;

/** Ett svar i stället för det rätta. Kastar när Drive inte svarar alls. */
export type Storning = () => Response;

/** En text i felsvaren som aldrig får synas i ett fel eller i loggen. */
export const SVARSTEXT = "pahittad svarstext";

const LISTNINGEN = "/drive/v3/files";

export interface Anropet {
  readonly adress: URL;
  readonly metod: string;
  readonly intervall: string | null;
}

export const drivesvar =
  (status: number, reason = "pahittad"): Storning =>
  () =>
    Response.json(
      { error: { code: status, message: SVARSTEXT, errors: [{ reason, message: SVARSTEXT }] } },
      { status },
    );

export const ingetSvar: Storning = () => {
  throw new TypeError(`fetch failed ${SVARSTEXT}`);
};

/** Fälten inom `files(…)` i en listning. */
export const falten = (adress: URL): string[] =>
  (/files\(([^)]*)\)/.exec(adress.searchParams.get("fields") ?? "")?.[1] ?? "")
    .split(",")
    .map((faltet) => faltet.trim());

const medFalten = (filen: object, namnen: readonly string[]): object =>
  Object.fromEntries(Object.entries(filen).filter(([namn]) => namnen.includes(namn)));

const VILLKOREN = {
  corpora: "drive",
  driveId: ENHETEN,
  includeItemsFromAllDrives: "true",
  supportsAllDrives: "true",
};

const soksIEnheten = (adress: URL): boolean =>
  Object.entries(VILLKOREN).every(([namn, varde]) => adress.searchParams.get(namn) === varde);

export class FalsktDriveApi {
  readonly anropen: Anropet[] = [];
  /** Störningarna för de första anropen, en per anrop. */
  readonly storningar: Storning[] = [];
  /** Så många filer ryms på en sida. Drive får svara med färre än frågan ber om. */
  sidan = 1_000;
  readonly #filer: readonly drive_v3.Schema$File[];
  readonly #innehallet: Buffer;

  constructor(filer: readonly drive_v3.Schema$File[] = [], innehallet = Buffer.alloc(0)) {
    this.#filer = filer;
    this.#innehallet = innehallet;
  }

  klient(): drive_v3.Drive {
    const fetchImplementation: Hamta = async (adress, installningar) => {
      await Promise.resolve();
      return this.#svara(new Request(adress, installningar));
    };
    return drive({ version: "v3", fetchImplementation });
  }

  #svara(fragan: Request): Response {
    const adress = new URL(fragan.url);
    const intervall = fragan.headers.get("range");
    this.anropen.push({ adress, metod: fragan.method, intervall });
    const storningen = this.storningar.shift();
    if (storningen !== undefined) {
      return storningen();
    }
    return adress.pathname === LISTNINGEN ? this.#lista(adress) : this.#las(adress, intervall);
  }

  #lista(adress: URL): Response {
    const medPapperskorgen = !/trashed\s*=\s*false/.test(adress.searchParams.get("q") ?? "");
    const traffar = this.#filer.filter(({ trashed }) => medPapperskorgen || trashed !== true);
    const start = Number(adress.searchParams.get("pageToken") ?? 0);
    const slut = start + this.sidan;
    const sidans = traffar.slice(start, slut).map((filen) => medFalten(filen, falten(adress)));
    const merFinns =
      slut < traffar.length && (adress.searchParams.get("fields") ?? "").includes("nextPageToken");
    return Response.json({
      files: soksIEnheten(adress) ? sidans : [],
      ...(merFinns ? { nextPageToken: String(slut) } : {}),
    });
  }

  /** Filens innehåll, som Drive bara ger med `alt=media`. */
  #las(adress: URL, intervall: string | null): Response {
    const fragan = adress.searchParams;
    if (fragan.get("alt") !== "media" || fragan.get("supportsAllDrives") !== "true") {
      return drivesvar(404, "notFound")();
    }
    const [, start, slut] = /^bytes=(\d+)-(\d+)$/.exec(intervall ?? "") ?? [];
    if (start === undefined || slut === undefined) {
      return new Response(new Uint8Array(this.#innehallet));
    }
    const delen = this.#innehallet.subarray(Number(start), Number(slut) + 1);
    return new Response(new Uint8Array(delen), { status: 206 });
  }
}
