// En falsk Drive i minnet för röktestets steg, utan nät. Den svarar som Drives API v3 för en delad
// enhet: 401 utan rätt token och 404 utan supportsAllDrives=true (underlaget i R23).
import { createHash } from "node:crypto";

import type { Hamta } from "./drive.ts";

export const TOKEN = "pahittad-token";
export const ENHET = "pahittad-enhet";
export const OSORTERAT_ID = "pahittat-id-osorterat";
export const SORTERAT_ID = "pahittat-id-sorterat";
export const ANNAN_FIL_ID = "pahittat-id-annan-fil";
export const NY_FIL_ID = "pahittat-id-ny-fil";
export const SVARSTEXT = "pahittad svarstext";

const FILERNA = "/drive/v3/files";
const MAPPTYPEN = "application/vnd.google-apps.folder";

export type Atgard = "sök" | "ladda upp" | "läs" | "ändra";

export interface Post {
  readonly name: string;
  readonly mimeType: string;
  readonly parents: readonly string[];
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
  innehall: Buffer.alloc(0),
  trashed: false,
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

export class FalskDrive {
  readonly poster = new Map<string, Post>([
    [OSORTERAT_ID, post("Osorterat", MAPPTYPEN, ENHET)],
    [SORTERAT_ID, post("Sorterat", MAPPTYPEN, ENHET)],
    [ANNAN_FIL_ID, post("annan.wav", "audio/wav", OSORTERAT_ID)],
  ]);
  /** Metoden och sökvägen för varje anrop, i ordning. */
  readonly anropen: string[] = [];
  /** Åtgärder som svarar med ett fel, eller kastar, i stället för att utföras. */
  readonly storningar = new Map<Atgard, Storningen>();
  /** Uppgifter som Drive svarar med i stället för de rätta när en fil läses. */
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
    const traffar = [...this.poster].filter(([, { name, mimeType, parents }]) =>
      [`'${parents.join()}' in parents`, `name = '${name}'`, `mimeType = '${mimeType}'`].every(
        (villkor) => fragan.includes(villkor),
      ),
    );
    return json({ files: soksI(adress) ? traffar.map(([id]) => ({ id })) : [] });
  }

  #laddaUpp(begaran: Begaran): Response {
    const [uppgifterna = "{}", innehallet = ""] = delarna(begaran);
    const { name, parents } = JSON.parse(uppgifterna) as Pick<Post, "name" | "parents">;
    const innehall = Buffer.from(innehallet, "latin1");
    this.poster.set(NY_FIL_ID, { name, mimeType: "audio/wav", parents, innehall, trashed: false });
    return json({ id: NY_FIL_ID });
  }

  #las({ adress }: Begaran): Response {
    const filen = this.poster.get(adress.pathname.slice(FILERNA.length + 1));
    if (filen === undefined) {
      return driveFel(404)(adress.href);
    }
    const md5Checksum = createHash("md5").update(filen.innehall).digest("hex");
    return json({ parents: filen.parents, md5Checksum, ...this.falskaUppgifter });
  }

  #andra({ adress, kropp }: Begaran): Response {
    const id = adress.pathname.slice(FILERNA.length + 1);
    const filen = this.poster.get(id);
    if (filen === undefined) {
      return driveFel(404)(adress.href);
    }
    this.poster.set(id, { ...filen, ...(JSON.parse(kropp.toString()) as Partial<Post>) });
    return json({ id });
  }
}
