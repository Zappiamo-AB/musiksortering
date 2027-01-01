// Mapparna som filer flyttas till. De som saknas skapas, och en ny genre märks (R20 punkt 5, R26
// punkt 5 och specs/002-sortering/contracts/jobbet.md, avsnittet Mapparna i den delade enheten).
import { jamforbar } from "../doman/platsindex.ts";
import type { Genomgang } from "./genomgang.ts";
import type { Drive } from "./portar.ts";

/**
 * Ger id:t för mappen med sökvägen från enhetens rot. En ny genre märks: mappen som finns får
 * märkningen, och en som saknas skapas med den. Mapparna ovanför märks inte.
 */
export type Mappuppslag = (sokvag: string, arNyGenre?: boolean) => Promise<string>;

/** Uppslaget för en körning. En mapp som saknas skapas en gång, med mapparna ovanför den. */
export const skapaMappuppslag = (
  {
    enhet,
    drive,
  }: { readonly enhet: string; readonly drive: Pick<Drive, "skapaMapp" | "markaSomGenre"> },
  { mappar }: Pick<Genomgang, "mappar">,
): Mappuppslag => {
  const kanda = new Map(mappar);

  const mappensId: Mappuppslag = async (sokvag, arNyGenre = false) => {
    const kand = kanda.get(jamforbar(sokvag));
    if (kand !== undefined) {
      if (arNyGenre) {
        await drive.markaSomGenre(kand);
      }
      return kand;
    }
    const snittet = sokvag.lastIndexOf("/");
    const foralder = snittet === -1 ? enhet : await mappensId(sokvag.slice(0, snittet));
    const id = await drive.skapaMapp({
      namn: sokvag.slice(snittet + 1),
      foralder,
      skapadGenre: arNyGenre,
    });
    kanda.set(jamforbar(sokvag), id);
    return id;
  };
  return mappensId;
};
