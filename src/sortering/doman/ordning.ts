// Ordningen som filerna i Osorterat behandlas i (R15 punkt 5 i specs/002-sortering).
import type { Musikfil } from "./musikfil.ts";

/** Efter när filen skapades i Drive och sedan efter id, båda stigande. */
export const iOrdning = <Fil extends Musikfil>(filer: readonly Fil[]): readonly Fil[] =>
  filer.toSorted(
    (a, b) => a.skapad.getTime() - b.skapad.getTime() || Number(a.id > b.id) - Number(a.id < b.id),
  );
