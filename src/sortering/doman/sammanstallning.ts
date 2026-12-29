// Sammanställningen av en körning, med fälten som finns än så länge
// (specs/002-sortering/contracts/revisionslogg.md, avsnittet Sammanställning).
import type { Beslut } from "./beslut.ts";

/** `upptagen` när en annan körning pågick. */
export type Utfall = "klar" | "avbruten" | "upptagen";

export interface Korningsresultat {
  /** Besluten som körningen hann med. */
  readonly beslut: readonly Beslut[];
  /** Filerna som inte hanns med inom tidsbudgeten. */
  readonly kvar: number;
  readonly utfall: Utfall;
  /** Felet som avbröt körningen, utan filnamn. */
  readonly fel?: string;
}

export interface Sammanstallning extends Omit<Korningsresultat, "beslut"> {
  readonly flyttade: number;
  readonly vantar: number;
}

export const sammanstall = ({ beslut, ...resten }: Korningsresultat): Sammanstallning => {
  const antalet = (typ: Beslut["typ"]): number => beslut.filter((ett) => ett.typ === typ).length;
  return { flyttade: antalet("flytta"), vantar: antalet("vanta"), ...resten };
};
