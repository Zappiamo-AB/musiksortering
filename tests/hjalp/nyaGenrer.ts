// Det som testerna av nya genrer läser ur Drive i minnet och ur revisionsloggen (T219 och T220,
// FR-016a i specs/002-sortering).
import type { DriveIMinnet } from "./driveIMinnet.ts";

/** Mapparna under Sorterat, utan Sorterat själv. */
export const mapparnaISorterat = (drive: DriveIMinnet): readonly string[] =>
  drive.mapparna().filter((sokvag) => sokvag.startsWith("Sorterat/"));

export interface Raden {
  readonly handelse: string;
  readonly status: string;
  readonly filId: string;
  readonly mappEfter: string;
  readonly nyGenre?: string;
  readonly skal?: { readonly text: string };
}

/** Raderna som skrevs före varje ändring, i ordning. En provkörning har bara sådana. */
export const paborjade = (revisionsrader: readonly unknown[]): readonly Raden[] =>
  (revisionsrader as readonly Raden[]).filter(({ status }) => status === "paborjad");

/** Mappen som varje fil gick till, eller skulle ha gått till, i ordningen de avgjordes. */
export const platserna = (revisionsrader: readonly unknown[]): readonly (readonly string[])[] =>
  paborjade(revisionsrader).map(({ filId, mappEfter }) => [filId, mappEfter]);
