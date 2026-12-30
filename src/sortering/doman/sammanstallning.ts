// Sammanställningen av en körning, med fälten som finns än så länge
// (specs/002-sortering/contracts/revisionslogg.md, avsnittet Sammanställning).
import type { Beslut } from "./beslut.ts";
import type { Musikfil } from "./musikfil.ts";
import type { Skal } from "./skal.ts";

/** `upptagen` när en annan körning pågick. */
export type Utfall = "klar" | "avbruten" | "upptagen";

/** En fil i Osorterat och beslutet för den. */
export interface Avgjord {
  readonly fil: Pick<Musikfil, "id" | "namn">;
  readonly beslut: Beslut;
}

export interface Korningsresultat {
  /** Filerna som körningen hann med, i ordningen de avgjordes. */
  readonly avgjorda: readonly Avgjord[];
  /** Filerna som inte hanns med inom tidsbudgeten, eller var kvar när antalet i `--hogst` var nått. */
  readonly kvar: number;
  readonly utfall: Utfall;
  /** Felet som avbröt körningen, utan filnamn. */
  readonly fel?: string;
}

/** En fil till Manuell hantering, med namnet den har i Osorterat. */
export interface ManuellFil {
  readonly filId: string;
  readonly namn: string;
  readonly skal: Skal;
}

export interface Sammanstallning extends Omit<Korningsresultat, "avgjorda"> {
  readonly flyttade: number;
  readonly manuell: readonly ManuellFil[];
  readonly vantar: number;
}

const manuellaFiler = (avgjorda: readonly Avgjord[]): readonly ManuellFil[] =>
  avgjorda.flatMap(({ fil, beslut }) =>
    beslut.typ === "manuell" ? [{ filId: fil.id, namn: fil.namn, skal: beslut.skal }] : [],
  );

export const sammanstall = ({ avgjorda, ...resten }: Korningsresultat): Sammanstallning => {
  const antalet = (typ: Beslut["typ"]): number =>
    avgjorda.filter(({ beslut }) => beslut.typ === typ).length;
  return {
    flyttade: antalet("flytta"),
    manuell: manuellaFiler(avgjorda),
    vantar: antalet("vanta"),
    ...resten,
  };
};
