// Posterna på standard ut, en JSON-rad per post, i formatet i
// specs/002-sortering/contracts/revisionslogg.md.
import type { Driftlogg, Revisionslogg, Slutkod } from "../tillampning/portar.ts";

/** Driftposterna för hela jobbet. Körningen får bara den del som porten har. */
export interface JobbetsDriftlogg extends Driftlogg {
  readonly start: () => void;
  readonly slut: (slutkod: Slutkod) => void;
}

export interface Loggmiljo {
  /** Cloud Runs körning, eller `lokal` utanför Cloud Run. */
  readonly korning: string;
  readonly prov: boolean;
  readonly nu: () => Date;
  readonly skriv: (text: string) => void;
}

type Severity = "INFO" | "WARNING" | "ERROR";

/** Skriver poster av en sort, med de gemensamma fälten före postens egna. */
const skapaSkrivare =
  (logg: "revision" | "sammanstallning" | "drift", { korning, prov, nu, skriv }: Loggmiljo) =>
  (severity: Severity, falten: object): void => {
    const post = { logg, severity, tid: nu().toISOString(), korning, prov, ...falten };
    skriv(`${JSON.stringify(post)}\n`);
  };

export const skapaDriftlogg = (miljon: Loggmiljo): JobbetsDriftlogg => {
  const skrivPosten = skapaSkrivare("drift", miljon);
  return {
    start: () => {
      skrivPosten("INFO", { handelse: "start" });
    },
    slut: (slutkod) => {
      skrivPosten("INFO", { handelse: "slut", slutkod });
    },
    omforsok: ({ anrop, status, forsok }) => {
      skrivPosten("WARNING", { handelse: "omforsok", anrop, status, forsok });
    },
    fel: ({ fel, anrop, status }) => {
      skrivPosten("ERROR", { handelse: "fel", fel, anrop, status });
    },
  };
};

export const skapaRevisionslogg = (miljon: Loggmiljo): Revisionslogg => {
  const skrivRaden = skapaSkrivare("revision", miljon);
  const skrivSammanstallningen = skapaSkrivare("sammanstallning", miljon);
  return {
    rad: (raden) => {
      skrivRaden("INFO", raden);
    },
    sammanstallning: (sammanstallningen) => {
      skrivSammanstallningen(
        sammanstallningen.utfall === "avbruten" ? "ERROR" : "INFO",
        sammanstallningen,
      );
    },
  };
};
