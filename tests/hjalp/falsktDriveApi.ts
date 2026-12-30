// Drives API v3 utan nät, för testerna av adaptern för Drive. Den riktiga klienten i
// @googleapis/drive används, med ett falskt `fetch`, så att testerna ser varje anrop som skulle
// ha gått ut, också de som klienten gör om på egen hand. En ändring svarar som den delade enheten i
// tabellen Kontrollerat i testmiljön i R16 (specs/002-sortering).
import { drive, type drive_v3 } from "@googleapis/drive";

import { ENHETEN } from "./driveIMinnet.ts";

type Hamta = typeof fetch;
type Filen = drive_v3.Schema$File;
type Svaret = Response | undefined;

/**
 * Ett svar i stället för det rätta. Utan svar gäller det rätta. Kastar när Drive inte svarar alls.
 */
export type Storning = (fragan: Request) => Svaret | Promise<Svaret>;

/** En text i felsvaren som aldrig får synas i ett fel eller i loggen. */
export const SVARSTEXT = "pahittad svarstext";

const FILERNA = "/drive/v3/files";

/** Tiden som en ändring utan `modifiedTime` ger filen. */
const ANDRINGENS_TID = "2027-01-10T08:00:00.000Z";

export interface Anropet {
  /** Metodens namn i Drives API, till exempel `files.update`. */
  readonly namn: string;
  readonly adress: URL;
  readonly metod: string;
  readonly intervall: string | null;
  /** Kroppen som JSON, eller undefined för ett anrop utan kropp. */
  readonly kropp: unknown;
}

export const drivesvar =
  (status: number, reason = "pahittad") =>
  (): Response =>
    Response.json(
      { error: { code: status, message: SVARSTEXT, errors: [{ reason, message: SVARSTEXT }] } },
      { status },
    );

const finnsInte = drivesvar(404, "notFound");

/** Felet när en fil med id:t redan är skapad. */
const idFinns = drivesvar(409, "fileIdInUse");

/** Felet när en fil i en delad enhet inte skulle få exakt en förälder. */
const foraldrafelet = drivesvar(403, "teamDrivesParentLimit");

export const ingetSvar: Storning = () => {
  throw new TypeError(`fetch failed ${SVARSTEXT}`);
};

/** Drive svarar inte förrän anropet avbryts. */
export const hanger: Storning = ({ signal }) =>
  new Promise((_, avbryt) => {
    signal.addEventListener("abort", () => {
      avbryt(new DOMException("avbrutet", "AbortError"));
    });
  });

/** Fälten som anropet ber om: inom `files(…)` i en listning, annars hela `fields`. */
export const falten = (adress: URL): string[] => {
  const fragans = adress.searchParams.get("fields") ?? "";
  const valda = /files\(([^)]*)\)/.exec(fragans)?.[1] ?? fragans;
  return valda.split(",").map((faltet) => faltet.trim());
};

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

/** Utan `supportsAllDrives` finns ingen fil i en delad enhet. */
const narEnheten = (adress: URL): boolean =>
  adress.searchParams.get("supportsAllDrives") === "true";

/** Metoderna per HTTP-metod och det som adressen pekar på. */
const METODERNA: Readonly<Record<string, string>> = {
  "GET filerna": "files.list",
  "POST filerna": "files.create",
  "GET id": "files.generateIds",
  "GET filen": "files.get",
  "PATCH filen": "files.update",
};

const ADRESSERNA: Readonly<Record<string, string>> = {
  [FILERNA]: "filerna",
  [`${FILERNA}/generateIds`]: "id",
};

const metodensNamn = (metod: string, { pathname }: URL): string =>
  METODERNA[`${metod} ${ADRESSERNA[pathname] ?? "filen"}`] ?? "okänd";

const tolka = async (fragan: Request): Promise<Anropet> => {
  const adress = new URL(fragan.url);
  const text = await fragan.clone().text();
  return {
    namn: metodensNamn(fragan.method, adress),
    adress,
    metod: fragan.method,
    intervall: fragan.headers.get("range"),
    kropp: text === "" ? undefined : (JSON.parse(text) as unknown),
  };
};

const sistaDelen = (adress: URL): string => adress.pathname.split("/").at(-1) ?? "";

/** Om anropet byter filens enda förälder mot en annan, eller inte rör den. */
const behallerEnForalder = (adress: URL, { parents }: Filen): boolean => {
  const till = adress.searchParams.get("addParents");
  const fran = adress.searchParams.get("removeParents");
  return till === null ? fran === null : fran === parents?.join();
};

export class FalsktDriveApi {
  readonly anropen: Anropet[] = [];
  /** Störningarna för de första anropen, en per anrop. */
  readonly storningar: Storning[] = [];
  /** Störningen för varje anrop om filen med id:t. */
  readonly storningPerFil = new Map<string, Storning>();
  /** Störningarna för de första anropen av metoden, en per anrop, till exempel `files.update`. */
  readonly storningarPerMetod = new Map<string, Storning[]>();
  /** Så många filer ryms på en sida. Drive får svara med färre än frågan ber om. */
  sidan = 1_000;
  readonly #filer: Filen[];
  readonly #innehallet: Buffer;

  constructor(filer: readonly Filen[] = [], innehallet: Buffer = Buffer.alloc(0)) {
    this.#filer = [...filer];
    this.#innehallet = innehallet;
  }

  klient(): drive_v3.Drive {
    const fetchImplementation: Hamta = (adress, installningar) =>
      this.#svara(new Request(adress, installningar));
    return drive({ version: "v3", fetchImplementation });
  }

  /** Filerna som de ligger i Drive nu. */
  filerna(): readonly Filen[] {
    return structuredClone(this.#filer);
  }

  /** Namnen på metoderna som har anropats, i ordning. */
  metoderna(): readonly string[] {
    return this.anropen.map(({ namn }) => namn);
  }

  /** Ändrar filen i Drive, som när en DJ flyttar den. */
  andraFilen(id: string, uppgifterna: Filen): void {
    const plats = this.#filer.findIndex((filen) => filen.id === id);
    this.#filer[plats] = { ...this.#filer[plats], ...uppgifterna };
  }

  /** Drive gör det som anropet ber om, men svaret är störningen. */
  gjortMen(storningen: Storning): Storning {
    return async (fragan) => {
      this.#rattSvar(await tolka(fragan));
      return storningen(fragan);
    };
  }

  async #svara(fragan: Request): Promise<Response> {
    const anropet = await tolka(fragan);
    this.anropen.push(anropet);
    return (await this.#storningen(anropet)?.(fragan)) ?? this.#rattSvar(anropet);
  }

  #storningen({ namn, adress }: Anropet): Storning | undefined {
    return (
      this.storningar.shift() ??
      this.storningarPerMetod.get(namn)?.shift() ??
      this.storningPerFil.get(sistaDelen(adress))
    );
  }

  #rattSvar({ namn, adress, intervall, kropp }: Anropet): Response {
    const svaren: Readonly<Record<string, () => Response>> = {
      "files.list": () => this.#lista(adress),
      "files.create": () => this.#skapa(adress, kropp as Filen),
      "files.generateIds": () => this.#hamtaId(),
      "files.get": () => this.#las(adress, intervall),
      "files.update": () => this.#andra(adress, kropp as Filen),
    };
    return (svaren[namn] ?? finnsInte)();
  }

  /** Ett nytt id varje gång. */
  #hamtaId(): Response {
    return Response.json({
      kind: "drive#generatedIds",
      space: "drive",
      ids: [`hamtat-id-${this.anropen.length.toString()}`],
    });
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

  #skapa(adress: URL, uppgifterna: Filen): Response {
    if (!narEnheten(adress)) {
      return finnsInte();
    }
    if (this.#filer.some(({ id }) => id === uppgifterna.id)) {
      return idFinns();
    }
    const tiderna = { createdTime: ANDRINGENS_TID, modifiedTime: ANDRINGENS_TID };
    const ny = { id: `ny-${this.#filer.length.toString()}`, ...tiderna, ...uppgifterna };
    this.#filer.push(ny);
    return Response.json(medFalten(ny, falten(adress)));
  }

  /** Allt i anropet ändras, eller inget. */
  #andra(adress: URL, uppgifterna: Filen): Response {
    const filen = this.#hitta(adress);
    if (filen === undefined) {
      return finnsInte();
    }
    if (!behallerEnForalder(adress, filen)) {
      return foraldrafelet();
    }
    const till = adress.searchParams.get("addParents");
    const andrad: Filen = {
      ...filen,
      modifiedTime: ANDRINGENS_TID,
      ...uppgifterna,
      ...(till === null ? {} : { parents: [till] }),
    };
    this.#filer[this.#filer.indexOf(filen)] = andrad;
    return Response.json(medFalten(andrad, falten(adress)));
  }

  /** Filens uppgifter, eller dess innehåll med `alt=media`. */
  #las(adress: URL, intervall: string | null): Response {
    const filen = this.#hitta(adress);
    if (filen === undefined) {
      return finnsInte();
    }
    return adress.searchParams.get("alt") === "media"
      ? this.#lasInnehallet(intervall)
      : Response.json(medFalten(filen, falten(adress)));
  }

  #lasInnehallet(intervall: string | null): Response {
    const [, start, slut] = /^bytes=(\d+)-(\d+)$/.exec(intervall ?? "") ?? [];
    if (start === undefined || slut === undefined) {
      return new Response(new Uint8Array(this.#innehallet));
    }
    const delen = this.#innehallet.subarray(Number(start), Number(slut) + 1);
    return new Response(new Uint8Array(delen), { status: 206 });
  }

  #hitta(adress: URL): Filen | undefined {
    return narEnheten(adress) ? this.#filer.find(({ id }) => id === sistaDelen(adress)) : undefined;
  }
}
