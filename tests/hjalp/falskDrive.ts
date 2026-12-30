// En falsk Drive i minnet för röktestets steg, utan nät. Den svarar som Drives API v3 för en delad
// enhet: 401 utan rätt token och 404 utan supportsAllDrives=true (underlaget i R23). Svaren har bara
// fälten i `fields`, och en sökning utan `trashed = false` tar med det som ligger i papperskorgen.
import { createHash } from "node:crypto";

import type { Hamta } from "./anrop.ts";

export const TOKEN = "pahittad-token";
export const ENHET = "pahittad-enhet";
export const OSORTERAT_ID = "pahittat-id-osorterat";
export const SORTERAT_ID = "pahittat-id-sorterat";
export const MANUELL_ID = "pahittat-id-manuell";
export const HOUSE_ID = "pahittat-id-house";
/** Genremappen Electro under House i Sorterat, som röktestets fil ska till. */
export const GENREMAPPEN_ID = "pahittat-id-genremappen";
export const ANNAN_FIL_ID = "pahittat-id-annan-fil";
export const NY_FIL_ID = "pahittat-id-ny-fil";
export const SVARSTEXT = "pahittad svarstext";

const FILERNA = "/drive/v3/files";
const MAPPTYPEN = "application/vnd.google-apps.folder";
/** Fälten som Drive svarar med när frågan saknar `fields`. */
const FORVALDA_FALT = "id,name,mimeType";
/** Tiden som Drive ger en fil som laddas upp utan egna tider: testets start. */
const UPPLADDNINGENS_TID = "2027-01-10T08:00:00.000Z";

export type Atgard = "sök" | "ladda upp" | "läs" | "ändra";

export interface Post {
  readonly name: string;
  readonly mimeType: string;
  readonly parents: readonly string[];
  readonly createdTime: string;
  readonly modifiedTime: string;
  readonly innehall: Buffer;
  readonly trashed: boolean;
}

interface Begaran {
  readonly adress: URL;
  readonly metod: string;
  readonly huvuden: Headers;
  readonly kropp: Buffer;
}

type Storningen = (adress: string) => Response;

const post = (name: string, mimeType: string, mapp: string): Post => ({
  name,
  mimeType,
  parents: [mapp],
  createdTime: UPPLADDNINGENS_TID,
  modifiedTime: UPPLADDNINGENS_TID,
  innehall: Buffer.alloc(0),
  trashed: false,
});

/** En mapp i enhetens rot som ligger i papperskorgen. */
export const mappIPapperskorgen = (name: string): Post => ({
  ...post(name, MAPPTYPEN, ENHET),
  trashed: true,
});

const json = (kropp: unknown): Response => Response.json(kropp);

/** Ett fel från Drive. Texten har id och adress, som röktestet aldrig får visa. */
export const driveFel =
  (status: number): Storningen =>
  (adress) =>
    Response.json({ error: { message: `${SVARSTEXT} ${ENHET} ${adress}` } }, { status });

const atgarden = ({ adress, metod }: Begaran): Atgard | undefined => {
  const nyckeln = `${metod} ${adress.pathname.replace(/\/files\/.+$/, "/files/<id>")}`;
  const atgarderna: Readonly<Record<string, Atgard>> = {
    [`GET ${FILERNA}`]: "sök",
    [`POST /upload${FILERNA}`]: "ladda upp",
    [`GET ${FILERNA}/<id>`]: "läs",
    [`PATCH ${FILERNA}/<id>`]: "ändra",
  };
  return atgarderna[nyckeln];
};

/** Delarna i en kropp med multipart/related, utan sina huvuden. */
const delarna = ({ huvuden, kropp }: Begaran): string[] => {
  const gransen = /boundary=(.+)$/.exec(huvuden.get("content-type") ?? "")?.[1] ?? "";
  return kropp
    .toString("latin1")
    .split(`--${gransen}`)
    .slice(1, -1)
    .map((del) => del.slice(del.indexOf("\r\n\r\n") + 4, -2));
};

const soksI = (adress: URL): boolean =>
  adress.searchParams.get("corpora") === "drive" &&
  adress.searchParams.get("driveId") === ENHET &&
  adress.searchParams.get("includeItemsFromAllDrives") === "true";

/** Filens uppgifter med bara fälten som frågan ber om, för en sökning inom `files(…)`. */
const valdaFalt = (adress: URL, uppgifterna: object): object => {
  const falten = adress.searchParams.get("fields") ?? FORVALDA_FALT;
  const namnen = falten.replace(/^files\((.*)\)$/, "$1").split(",");
  return Object.fromEntries(Object.entries(uppgifterna).filter(([namn]) => namnen.includes(namn)));
};

const uppfyller = (fragan: string, { name, mimeType, parents, trashed }: Post): boolean =>
  [`'${parents.join()}' in parents`, `name = '${name}'`, `mimeType = '${mimeType}'`].every(
    (villkor) => fragan.includes(villkor),
  ) && !(trashed && fragan.includes("trashed = false"));

export class FalskDrive {
  readonly poster = new Map<string, Post>([
    [OSORTERAT_ID, post("Osorterat", MAPPTYPEN, ENHET)],
    [SORTERAT_ID, post("Sorterat", MAPPTYPEN, ENHET)],
    [MANUELL_ID, post("Manuell hantering", MAPPTYPEN, ENHET)],
    [HOUSE_ID, post("House", MAPPTYPEN, SORTERAT_ID)],
    [GENREMAPPEN_ID, post("Electro", MAPPTYPEN, HOUSE_ID)],
    [ANNAN_FIL_ID, post("annan.wav", "audio/wav", OSORTERAT_ID)],
  ]);
  /** Metoden och sökvägen för varje anrop, i ordning. */
  readonly anropen: string[] = [];
  /** Åtgärder som svarar med ett fel, eller kastar, i stället för att utföras. */
  readonly storningar = new Map<Atgard, Storningen>();
  /** Uppgifter som Drive svarar med i stället för de rätta när röktestets fil läses. */
  falskaUppgifter: object = {};

  readonly #utfor: Readonly<Record<Atgard, (begaran: Begaran) => Response>> = {
    sök: (begaran) => this.#sok(begaran),
    "ladda upp": (begaran) => this.#laddaUpp(begaran),
    läs: (begaran) => this.#las(begaran),
    ändra: (begaran) => this.#andra(begaran),
  };

  readonly hamta: Hamta = async (adress, installningar) => {
    const fragan = new Request(adress, installningar);
    return this.#svara({
      adress: new URL(adress),
      metod: fragan.method,
      huvuden: fragan.headers,
      kropp: Buffer.from(await fragan.arrayBuffer()),
    });
  };

  /** Id för det som ligger i papperskorgen. */
  papperskorgen(): string[] {
    return [...this.poster].filter(([, { trashed }]) => trashed).map(([id]) => id);
  }

  /** Jobbets flytt av röktestets fil. Bara en fil som ligger i Osorterat flyttas. */
  flytta(mappId: string, name: string): void {
    const filen = this.poster.get(NY_FIL_ID);
    if (filen?.trashed === false && filen.parents.join() === OSORTERAT_ID) {
      this.poster.set(NY_FIL_ID, { ...filen, name, parents: [mappId] });
    }
  }

  #svara(begaran: Begaran): Response {
    this.anropen.push(`${begaran.metod} ${begaran.adress.pathname}`);
    if (begaran.huvuden.get("authorization") !== `Bearer ${TOKEN}`) {
      return driveFel(401)(begaran.adress.href);
    }
    const atgard = atgarden(begaran);
    if (atgard === undefined || begaran.adress.searchParams.get("supportsAllDrives") !== "true") {
      return driveFel(404)(begaran.adress.href);
    }
    return this.storningar.get(atgard)?.(begaran.adress.href) ?? this.#utfor[atgard](begaran);
  }

  #sok({ adress }: Begaran): Response {
    const fragan = adress.searchParams.get("q") ?? "";
    const traffar = [...this.poster].filter(([, posten]) => uppfyller(fragan, posten));
    const filerna = traffar.map(([id, { name, mimeType, parents }]) =>
      valdaFalt(adress, { id, name, mimeType, parents }),
    );
    return json({ files: soksI(adress) ? filerna : [] });
  }

  #laddaUpp(begaran: Begaran): Response {
    const [uppgifterna = "{}", innehallet = ""] = delarna(begaran);
    const { name, parents, ...tiderna } = JSON.parse(uppgifterna) as Pick<
      Post,
      "name" | "parents"
    > &
      Partial<Post>;
    const innehall = Buffer.from(innehallet, "latin1");
    this.poster.set(NY_FIL_ID, {
      ...post(name, "audio/wav", parents.join()),
      ...tiderna,
      innehall,
    });
    return json(valdaFalt(begaran.adress, { id: NY_FIL_ID, name, parents }));
  }

  #las({ adress }: Begaran): Response {
    const id = adress.pathname.slice(FILERNA.length + 1);
    const filen = this.poster.get(id);
    if (filen === undefined) {
      return driveFel(404)(adress.href);
    }
    const { innehall, ...uppgifterna } = filen;
    const md5Checksum = createHash("md5").update(innehall).digest("hex");
    const falska = id === NY_FIL_ID ? this.falskaUppgifter : {};
    return json(valdaFalt(adress, { id, ...uppgifterna, md5Checksum, ...falska }));
  }

  #andra({ adress, kropp }: Begaran): Response {
    const id = adress.pathname.slice(FILERNA.length + 1);
    const filen = this.poster.get(id);
    if (filen === undefined) {
      return driveFel(404)(adress.href);
    }
    const andrad = { ...filen, ...(JSON.parse(kropp.toString()) as Partial<Post>) };
    this.poster.set(id, andrad);
    return json(valdaFalt(adress, { id, name: andrad.name, trashed: andrad.trashed }));
  }
}
