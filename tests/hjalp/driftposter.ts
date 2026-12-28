// Läser posterna som jobbet skriver på standard ut, en JSON-rad per post, och bygger de
// förväntade driftposterna (specs/002-sortering/contracts/revisionslogg.md).
import { expect } from "vitest";

/** Tiden i fältet `tid`: datum, tid och `Z` eller en förskjutning (RFC 3339). */
const RFC_3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** Posterna i utskriften. Kastar ett fel när en rad inte är JSON. */
export const posterna = (utskrift: string): unknown[] =>
  utskrift
    .trimEnd()
    .split("\n")
    .map((rad) => JSON.parse(rad) as unknown);

/** En förväntad driftpost: de gemensamma fälten och postens egna, och inga andra fält. */
export const driftpost = (
  { korning, prov }: { readonly korning: string; readonly prov: boolean },
  egna: object,
): object => ({
  logg: "drift",
  severity: "INFO",
  tid: expect.stringMatching(RFC_3339) as unknown,
  korning,
  prov,
  ...egna,
});
