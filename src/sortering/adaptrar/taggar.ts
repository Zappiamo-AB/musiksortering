// Taggarna ur en ljudfil i Drive, med music-metadata (R17 punkt 1, 2, 3 och 8 i
// specs/002-sortering). Bara de byteintervall som taggarna ligger i hämtas, och bara genre, artist
// och titel lämnar adaptern (FR-007).
import { tokenizer, type IRangeRequestClient } from "@tokenizer/range";
import { parseFromTokenizer, type IAudioMetadata, type ITag } from "music-metadata";

import { andelsenUr } from "../doman/filnamn.ts";
import type { Musikfil } from "../doman/musikfil.ts";
import { gallandeTaggar, type Taggar, type TaggarPerTyp, type Taggtyp } from "../doman/taggar.ts";

/** Byten från `start` till och med `slut`. Ger alla byten, eller kastar ett fel. */
export type LasIntervall = (id: string, start: number, slut: number) => Promise<Uint8Array>;

export type FilAttLasa = Pick<Musikfil, "id" | "namn" | "storlek">;

export interface Tagglasare {
  /**
   * Taggarna, eller null när filen inte går att tolka eller har ett annat format än ändelsen
   * säger. Ett fel från Drive kastas vidare.
   */
  readonly las: (fil: FilAttLasa) => Promise<Taggar | null>;
}

/** Minsta läsningen i byte. Varje anrop till Drive kostar mer än de extra byten. */
const MINSTA_LASNING = 64 * 1024;

interface Ljudformatet {
  /** Behållaren som music-metadata läser ut. */
  readonly behallare: RegExp;
  /** Ändelsen som avgör vilken tagg som är formatets egen. */
  readonly egen: string;
  readonly andelser: readonly string[];
}

// M4A och AAC är ett ljudformat i specen, så båda ändelserna godtas för båda behållarna.
const LJUDFORMATEN: readonly Ljudformatet[] = [
  { behallare: /^MPEG$/u, egen: "mp3", andelser: ["mp3"] },
  { behallare: /^FLAC$/u, egen: "flac", andelser: ["flac"] },
  { behallare: /^Ogg$/u, egen: "ogg", andelser: ["ogg"] },
  { behallare: /^WAVE$/u, egen: "wav", andelser: ["wav"] },
  { behallare: /^AIFF(?:-C)?$/u, egen: "aiff", andelser: ["aif", "aiff"] },
  { behallare: /^ADTS\//u, egen: "aac", andelser: ["aac", "m4a"] },
  // MP4 anges som märkena i filens början, till exempel `M4A/mp42/isom`.
  {
    behallare: /(?:^|\/)(?:M4[AB]|mp4[12]|iso\w|dash)(?:\/|$)/u,
    egen: "m4a",
    andelser: ["m4a", "aac"],
  },
];

/** Namnen i music-metadata på taggarna av varje sort. */
const TAGGTYPERNA: readonly (readonly [Taggtyp, readonly string[]])[] = [
  ["id3v2", ["ID3v2.4", "ID3v2.3", "ID3v2.2"]],
  ["vorbis", ["vorbis"]],
  ["ilst", ["iTunes"]],
  ["id3v1", ["ID3v1"]],
  ["riffInfo", ["exif"]],
];

/** Fältens namn i ID3v2.3 och 2.4, ID3v2.2, Vorbis, ilst, ID3v1 och RIFF INFO. */
const FALTEN = {
  genre: ["TCON", "TCO", "GENRE", "\u00a9gen", "gnre", "genre", "IGNR"],
  artist: ["TPE1", "TP1", "ARTIST", "\u00a9ART", "artist", "IART"],
  titel: ["TIT2", "TT2", "TITLE", "\u00a9nam", "title", "INAM"],
} as const;

const vardena = (taggarna: readonly ITag[], falt: keyof typeof FALTEN): string[] => {
  const namnen: readonly string[] = FALTEN[falt];
  return taggarna.flatMap(({ id, value }) =>
    namnen.includes(id) && typeof value === "string" ? [value] : [],
  );
};

const trefalten = (taggarna: readonly ITag[]): Taggar => ({
  genrer: vardena(taggarna, "genre"),
  artist: vardena(taggarna, "artist")[0] ?? null,
  titel: vardena(taggarna, "titel")[0] ?? null,
});

const perTyp = (native: IAudioMetadata["native"]): TaggarPerTyp => {
  const alla: Readonly<Partial<Record<string, readonly ITag[]>>> = native;
  return Object.fromEntries(
    TAGGTYPERNA.flatMap(([typ, namnen]) => {
      const taggarna = namnen.map((namn) => alla[namn]).find((en) => en !== undefined);
      return taggarna === undefined ? [] : [[typ, trefalten(taggarna)]];
    }),
  );
};

const taggarnaUr = ({ format, native }: IAudioMetadata, andelse: string): Taggar | null => {
  const formatet = LJUDFORMATEN.find(({ behallare }) => behallare.test(format.container ?? ""));
  return formatet?.andelser.includes(andelse) === true
    ? gallandeTaggar(formatet.egen, perTyp(native))
    : null;
};

/**
 * Filen i Drive för `@tokenizer/range`. music-metadata kan svälja ett läsfel och svara med det
 * den hann läsa, så källan minns det första felet, läser inget mer och kan kasta det efteråt.
 */
const skapaKalla = (lasIntervall: LasIntervall, fil: FilAttLasa) => {
  let misslyckad: Promise<Uint8Array> | undefined;

  const las = (start: number, slut: number): Promise<Uint8Array> => {
    if (misslyckad !== undefined) {
      return misslyckad;
    }
    const lasningen = lasIntervall(fil.id, start, slut);
    lasningen.catch(() => {
      misslyckad ??= lasningen;
    });
    return lasningen;
  };

  const huvudet = { size: fil.storlek, path: fil.namn, acceptPartialRequests: true };
  const klient: IRangeRequestClient = {
    getHeadInfo: () => Promise.resolve(huvudet),
    getResponse: (_metod, [start, slut] = [0, fil.storlek - 1]) =>
      Promise.resolve({
        ...huvudet,
        contentRange: { firstBytePosition: start, lastBytePosition: slut },
        arrayBuffer: () => las(start, slut),
      }),
    // Läsningarna avbryts aldrig.
    abort: () => undefined,
  };
  const kastaDrivefel = async (): Promise<void> => {
    await misslyckad;
  };
  return { klient, kastaDrivefel };
};

const tolka = async (klient: IRangeRequestClient): Promise<IAudioMetadata> =>
  parseFromTokenizer(await tokenizer(klient, { minimumChunkSize: MINSTA_LASNING }), {
    duration: false,
    skipCovers: true,
    // Förvalet delar artisten på `/` i ID3v2.3.
    id3v23Separator: "",
  });

export const skapaTagglasare = ({
  lasIntervall,
}: {
  readonly lasIntervall: LasIntervall;
}): Tagglasare => ({
  las: async (fil) => {
    // En tom fil har inget byteintervall att läsa.
    if (fil.storlek === 0) {
      return null;
    }
    const kallan = skapaKalla(lasIntervall, fil);
    // Alla fel från tolkningen betyder att filen inte går att tolka, utom felen från Drive.
    const metadata = await tolka(kallan.klient).catch(() => null);
    await kallan.kastaDrivefel();
    return metadata === null ? null : taggarnaUr(metadata, andelsenUr(fil.namn));
  },
});
