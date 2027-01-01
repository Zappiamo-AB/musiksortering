// Förutsättningarna och beviset som acceptanstesterna av sorteringen delar (T078, R22 punkt 6 i
// specs/002-sortering).
import { DriveIMinnet, mappId, type NyFil } from "./driveIMinnet.ts";
import { signaturen } from "./genrefacit.ts";
import type { korIngangen } from "./jobbkorning.ts";
import { ljudfil } from "./ljudfiler.ts";
import type { Taggfalten } from "./taggformat.ts";

type Korningen = Awaited<ReturnType<typeof korIngangen>>;

/** Taggarna i US1 scenario 1. */
export const TAGGARNA = { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" };

/** En påhittad MP3 i Osorterat, skapad dagen före körningen, med id:t efter namnet. */
export const mp3 = (namn: string, egen: Taggfalten, andrat: Partial<NyFil> = {}): NyFil => ({
  id: `fil-${namn}`,
  namn,
  foralder: mappId("Osorterat"),
  innehall: ljudfil("mp3", { egen }),
  skapad: new Date("2027-01-09T12:00:00Z"),
  ...andrat,
});

/** En påhittad MP3 vars genretagg har en giltig signatur ur facit (FR-016b). */
export const signerad = (
  namn: string,
  egen: Taggfalten & { readonly genre: string },
  andrat: Partial<NyFil> = {},
): NyFil => mp3(namn, { ...egen, signatur: signaturen(egen.genre) }, andrat);

/** Filen `natt.mp3` i US1 scenario 1. */
export const natten = (andrat: Partial<NyFil> = {}): NyFil => mp3("natt.mp3", TAGGARNA, andrat);

/** En delad enhet med de fyra mapparna och filerna. */
export const enhetMed = (...filerna: readonly NyFil[]): DriveIMinnet => {
  const drive = new DriveIMinnet().medMapparna();
  filerna.forEach((filen) => drive.laggFil(filen));
  return drive;
};

/** Sökvägarna till alla filer i enheten, i ordning. */
export const sokvagarna = (drive: DriveIMinnet): readonly string[] =>
  drive.filerna().map(({ sokvag }) => sokvag);

/** Beviset för ett scenario: körningarnas sammanställningar och revisionsrader. */
export const beviset = (...korningarna: readonly Korningen[]): object => ({
  sammanstallning: korningarna.flatMap(({ sammanstallningar }) => sammanstallningar),
  revisionsrader: korningarna.flatMap(({ revisionsrader }) => revisionsrader),
});
