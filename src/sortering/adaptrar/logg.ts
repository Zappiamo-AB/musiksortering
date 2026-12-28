// Driftposterna på standard ut, en JSON-rad per post, i formatet i
// specs/002-sortering/contracts/revisionslogg.md, avsnitten Gemensamma fält och Driftposter.

/** Jobbets slutkoder (specs/002-sortering/contracts/jobbet.md): 0 är klar och 1 är fel. */
export type Slutkod = 0 | 1;

type Handelse =
  { readonly handelse: "start" } | { readonly handelse: "slut"; readonly slutkod: Slutkod };

export interface Driftlogg {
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

export const skapaDriftlogg = ({ korning, prov, nu, skriv }: Loggmiljo): Driftlogg => {
  const skrivPosten = (handelsen: Handelse): void => {
    const post = {
      logg: "drift",
      severity: "INFO",
      tid: nu().toISOString(),
      korning,
      prov,
      ...handelsen,
    };
    skriv(`${JSON.stringify(post)}\n`);
  };

  return {
    start: () => {
      skrivPosten({ handelse: "start" });
    },
    slut: (slutkod) => {
      skrivPosten({ handelse: "slut", slutkod });
    },
  };
};
