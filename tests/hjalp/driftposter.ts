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

interface Korningen {
  readonly korning: string;
  readonly prov: boolean;
}

/** En förväntad post i loggen: de gemensamma fälten och postens egna, och inga andra fält. */
const posten = (logg: string, { korning, prov }: Korningen, egna: object): object => ({
  logg,
  severity: "INFO",
  tid: expect.stringMatching(RFC_3339) as unknown,
  korning,
  prov,
  ...egna,
});

export const driftpost = (korningen: Korningen, egna: object): object =>
  posten("drift", korningen, egna);

export const revisionspost = (korningen: Korningen, egna: object): object =>
  posten("revision", korningen, egna);

/** Kontraktet säger inte vilken `severity` sammanställningen har. */
export const sammanstallningspost = (korningen: Korningen, egna: object): object =>
  posten("sammanstallning", korningen, {
    severity: expect.stringMatching(/^(INFO|WARNING|ERROR)$/) as unknown,
    ...egna,
  });
