// Taggarna ur en ljudfil i Drive, med music-metadata (R17 punkt 1, 2, 3 och 8 i
// specs/002-sortering). Bara de byteintervall som taggarna ligger i hämtas, och bara genre, artist,
// titel och om genren är signerad lämnar adaptern (FR-007, R26 punkt 1–3).
import { createHash } from "node:crypto";

import { tokenizer, type IRangeRequestClient } from "@tokenizer/range";
import { parseFromTokenizer, type IAudioMetadata, type ITag } from "music-metadata";

import { andelsenUr } from "../doman/filnamn.ts";
import {
  forstaMedVarde,
  forstaVardena,
  gallandeTaggar,
  type Taggar,
  type TaggarPerTyp,
  type Tagginnehall,
  type Taggtyp,
} from "../doman/taggar.ts";
import type { FilAttLasa, LasIntervall, Tagglasare } from "../tillampning/portar.ts";

/** Minsta läsningen i byte. Varje anrop till Drive kostar mer än de extra byten. */
const MINSTA_LASNING = 512 * 1024;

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

/**
 * Fältens namn i ID3v2.3 och 2.4, ID3v2.2, Vorbis, ilst, ID3v1 och RIFF INFO. Signaturen finns bara
 * i ID3v2.3 och 2.4, Vorbis och ilst.
 */
const FALTEN = {
  genre: ["TCON", "TCO", "GENRE", "\u00a9gen", "genre", "IGNR"],
  /** Genren som ett nummer i `ilst`, som music-metadata gör om till text. */
  genrenummer: ["gnre"],
  artist: ["TPE1", "TP1", "ARTIST", "\u00a9ART", "artist", "IART"],
  titel: ["TIT2", "TT2", "TITLE", "\u00a9nam", "title", "INAM"],
  signatur: [
    "TXXX:MUSIKSORTERING_GENRE",
    "MUSIKSORTERING_GENRE",
    "----:se.zappiamo:MUSIKSORTERING_GENRE",
  ],
} as const;

const vardena = (taggarna: readonly ITag[], falt: keyof typeof FALTEN): string[] => {
  const namnen: readonly string[] = FALTEN[falt];
  return taggarna.flatMap(({ id, value }) =>
    namnen.includes(id) && typeof value === "string" ? [value] : [],
  );
};

const trefalten = (taggarna: readonly ITag[]): Tagginnehall => ({
  // I M4A gäller `©gen` före `gnre`, oavsett ordningen i filen (FR-007b).
  genrer: forstaMedVarde([vardena(taggarna, "genre"), vardena(taggarna, "genrenummer")]),
  artister: vardena(taggarna, "artist"),
  titel: vardena(taggarna, "titel")[0] ?? null,
});

/** music-metadata ger taggarna i filens ordning, och den ordningen avgör vilken som gäller. */
const perTyp = (native: IAudioMetadata["native"]): TaggarPerTyp => {
  const iFilensOrdning = Object.entries(native);
  return Object.fromEntries(
    TAGGTYPERNA.flatMap(([typ, namnen]) => {
      const avTypen = iFilensOrdning.filter(([namn]) => namnen.includes(namn));
      return avTypen.length === 0
        ? []
        : [[typ, forstaVardena(avTypen.map(([, taggarna]) => trefalten(taggarna)))]];
    }),
  );
};

/** Genreredigerarens signatur för genretaggen (R26 punkt 1). */
const signaturenFor = (genretagg: string): string => {
  const texten = `musiksortering-genre:${genretagg.trim().normalize("NFC")}`;
  return `v1:${createHash("sha256").update(texten, "utf8").digest("hex")}`;
};

/** Om filen har signaturen för sin första genre. En signatur för en annan genre räknas inte. */
const arSignerad = (
  native: IAudioMetadata["native"],
  [genretagg]: Tagginnehall["genrer"],
): boolean =>
  genretagg !== undefined &&
  vardena(Object.values(native).flat(), "signatur").includes(signaturenFor(genretagg));

const taggarnaUr = ({ format, native }: IAudioMetadata, andelse: string): Taggar | null => {
  const formatet = LJUDFORMATEN.find(({ behallare }) => behallare.test(format.container ?? ""));
  if (formatet?.andelser.includes(andelse) !== true) {
    return null;
  }
  const taggarna = gallandeTaggar(formatet.egen, perTyp(native));
  return { ...taggarna, signerad: arSignerad(native, taggarna.genrer) };
};

/**
 * Filen i Drive för `@tokenizer/range`. music-metadata kan svälja ett läsfel och svara med det
 * den hann läsa, så källan minns det första felet, läser inget mer och kan kasta det efteråt.
 */
const skapaKalla = (
  lasFilens: (start: number, slut: number) => Promise<Uint8Array>,
  fil: FilAttLasa,
) => {
  let misslyckad: Promise<Uint8Array> | undefined;

  const las = (start: number, slut: number): Promise<Uint8Array> => {
    if (misslyckad !== undefined) {
      return misslyckad;
    }
    const lasningen = lasFilens(start, slut);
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
    // music-metadata avbryter aldrig en läsning. Det gör körningens signal.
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
    // ID3v1 i filens slut läses bara när inga andra taggar har hittats (R17).
    skipPostHeaders: true,
    // Förvalet delar artisten på `/` i ID3v2.3.
    id3v23Separator: "",
  });

export const skapaTagglasare = ({
  lasIntervall,
}: {
  readonly lasIntervall: LasIntervall;
}): Tagglasare => ({
  las: async (fil, signal) => {
    // En tom fil har inget byteintervall att läsa.
    if (fil.storlek === 0) {
      return null;
    }
    const kallan = skapaKalla((start, slut) => lasIntervall(fil.id, start, slut, signal), fil);
    // Alla fel från tolkningen betyder att filen inte går att tolka, utom felen från Drive.
    const metadata = await tolka(kallan.klient).catch(() => null);
    await kallan.kastaDrivefel();
    return metadata === null ? null : taggarnaUr(metadata, andelsenUr(fil.namn));
  },
});
