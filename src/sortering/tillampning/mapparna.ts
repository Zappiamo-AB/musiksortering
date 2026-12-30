// Mapparna som filer flyttas till. De som saknas skapas (R20 punkt 5 och
// specs/002-sortering/contracts/jobbet.md, avsnittet Mapparna i den delade enheten).
import { jamforbar } from "../doman/platsindex.ts";
import type { Genomgang } from "./genomgang.ts";
import type { Drive } from "./portar.ts";

/** Ger id:t för mappen med sökvägen från enhetens rot. */
export type Mappuppslag = (sokvag: string) => Promise<string>;

/** Uppslaget för en körning. En mapp som saknas skapas en gång, med mapparna ovanför den. */
export const skapaMappuppslag = (
  { enhet, drive }: { readonly enhet: string; readonly drive: Pick<Drive, "skapaMapp"> },
  { mappar }: Pick<Genomgang, "mappar">,
): Mappuppslag => {
  const kanda = new Map(mappar);

  const mappensId: Mappuppslag = async (sokvag) => {
    const kand = kanda.get(jamforbar(sokvag));
    if (kand !== undefined) {
      return kand;
    }
    const snittet = sokvag.lastIndexOf("/");
    const foralder = snittet === -1 ? enhet : await mappensId(sokvag.slice(0, snittet));
    const id = await drive.skapaMapp({ namn: sokvag.slice(snittet + 1), foralder });
    kanda.set(jamforbar(sokvag), id);
    return id;
  };
  return mappensId;
};
