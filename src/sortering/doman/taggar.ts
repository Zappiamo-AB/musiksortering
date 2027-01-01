// Taggarna i en fil, och vilken av filens taggar som gäller (R17 punkt 2 i specs/002-sortering).

/** Det som sorteringen läser ur en av filens taggar. */
export interface Tagginnehall {
  /** Värdena i filens ordning, som de står i filen. Den första avgör mappen (FR-015). */
  readonly genrer: readonly string[];
  /** Värdena i filens ordning, som de står i filen. Alla står i filnamnet (FR-014). */
  readonly artister: readonly string[];
  readonly titel: string | null;
}

/** Det som gäller för filen. */
export interface Taggar extends Tagginnehall {
  /** Om filen har en giltig signatur för den första genren (FR-016b, R26 punkt 3). */
  readonly signerad: boolean;
}

/** Sorterna av taggar i en ljudfil. ID3v1 och RIFF INFO är reserver för formatets egen tagg. */
export type Taggtyp = "id3v2" | "vorbis" | "ilst" | "id3v1" | "riffInfo";

/** Taggarna som filen har, per sort. En sort som saknas helt i filen är inte med. */
export type TaggarPerTyp = Partial<Readonly<Record<Taggtyp, Tagginnehall>>>;

const INGA: Tagginnehall = { genrer: [], artister: [], titel: null };

/** Formatets egen tagg. MP3, rå AAC, AIFF och WAV har ID3v2. */
const EGEN_TAGG: Readonly<Partial<Record<string, Taggtyp>>> = {
  flac: "vorbis",
  ogg: "vorbis",
  m4a: "ilst",
};

const finns = (text: string | null): text is string => text !== null && text.trim() !== "";

/**
 * Det första av varje värde, som det står i filen. Två värden är samma när de är lika i NFC utan
 * blanksteg i början och slutet. Skiftläget skiljer dem (R17 punkt 5).
 */
const utanUpprepningar = (vardena: readonly string[]): readonly string[] => {
  const jamforbar = (varde: string): string => varde.trim().normalize("NFC");
  const jamforbara = vardena.map(jamforbar);
  return vardena.filter((ett, nummer) => jamforbara.indexOf(jamforbar(ett)) === nummer);
};

const omDenFinns = (text: string | null): string | null => (finns(text) ? text : null);

/** Den första listan som har ett värde. Den lämnas hel, så att två källors värden inte blandas. */
export const forstaMedVarde = (listorna: readonly (readonly string[])[]): readonly string[] =>
  listorna.find((vardena) => vardena.some(finns)) ?? [];

/**
 * Flera taggar av samma sort, i filens ordning, som en enda (FR-007a). Den första gäller, och ett
 * fält som saknas eller är tomt där tas helt från nästa tagg som har det. Värden läggs aldrig ihop.
 */
export const forstaVardena = (taggarna: readonly Tagginnehall[]): Tagginnehall => ({
  genrer: forstaMedVarde(taggarna.map(({ genrer }) => genrer)),
  artister: forstaMedVarde(taggarna.map(({ artister }) => artister)),
  titel: taggarna.map(({ titel }) => titel).find(finns) ?? null,
});

/**
 * Formatets egen tagg, eller en reserv när filen saknar den helt. Reserven fyller aldrig enstaka
 * fält. Ett fält med bara blanksteg räknas som saknat, och en upprepad artist är med en gång.
 */
export const gallandeTaggar = (andelse: string, perTyp: TaggarPerTyp): Tagginnehall => {
  const egen = perTyp[EGEN_TAGG[andelse] ?? "id3v2"];
  const { genrer, artister, titel } = egen ?? perTyp.riffInfo ?? perTyp.id3v1 ?? INGA;
  return {
    genrer: genrer.filter(finns),
    artister: utanUpprepningar(artister.filter(finns)),
    titel: omDenFinns(titel),
  };
};
