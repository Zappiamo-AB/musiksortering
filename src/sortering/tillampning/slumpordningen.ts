// Ordningen i en begränsad körning (FR-022a, R15 punkt 11 i specs/002-sortering). Den ligger inte i
// domänen, eftersom MD5 kommer från en av Nodes moduler.
import { createHash } from "node:crypto";

/** MD5 av id:t och sedan id:t. Summorna är lika långa, så texterna jämförs i den ordningen. */
const nyckelnFor = (id: string): string => createHash("md5").update(id).digest("hex") + id;

/** Efter MD5 av id:t, stigande: ser slumpmässig ut men är likadan varje gång. */
export const iSlumpordning = <Fil extends { readonly id: string }>(
  filer: readonly Fil[],
): readonly Fil[] =>
  filer
    .map((fil) => ({ fil, nyckel: nyckelnFor(fil.id) }))
    .toSorted((a, b) => Number(a.nyckel > b.nyckel) - Number(a.nyckel < b.nyckel))
    .map(({ fil }) => fil);
