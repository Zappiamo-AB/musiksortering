// Revisionsraden för ett beslut, innan något ändras i Drive
// (specs/002-sortering/contracts/revisionslogg.md, avsnittet Revisionsrad).
import type { Beslut } from "../doman/beslut.ts";
import type { Installningar } from "../doman/konfiguration.ts";
import type { Taggar } from "../doman/taggar.ts";
import type { FilIMapp } from "./genomgang.ts";
import type { Revisionsrad } from "./portar.ts";

/** Beslutet för en fil, med taggarna som avgjorde, eller null när de inte lästes. */
export interface AvgjordFil {
  readonly fil: FilIMapp;
  readonly taggar: Taggar | null;
  readonly beslut: Beslut;
}

type Malet = Pick<
  Revisionsrad,
  "handelse" | "namnEfter" | "mappEfter" | "skal" | "dubblettAv" | "nyGenre"
>;

/** Vart filen ska, eller null när den ligger kvar. */
const maletFor = (beslut: Beslut, mapparna: Installningar["mappar"]): Malet | null => {
  switch (beslut.typ) {
    case "flytta": {
      const { plats, nyGenre } = beslut;
      return {
        handelse: "flytt",
        namnEfter: plats.filnamn.namn,
        mappEfter: `${mapparna.sorterat}/${plats.genre.namn}`,
        ...(nyGenre === undefined ? {} : { nyGenre }),
      };
    }
    case "manuell":
      return {
        handelse: "manuell",
        namnEfter: beslut.namn,
        mappEfter: mapparna.manuell,
        skal: beslut.skal,
      };
    case "dubblett":
      return {
        handelse: "dubblett",
        namnEfter: beslut.namn,
        mappEfter: mapparna.dubbletter,
        skal: beslut.skal,
        dubblettAv: beslut.dubblettAv,
      };
    case "vanta":
      return null;
  }
};

/** Raden med status `paborjad`, eller null för en fil som väntar. */
export const paborjadRad = (
  { fil, taggar, beslut }: AvgjordFil,
  mapparna: Installningar["mappar"],
): Revisionsrad | null => {
  const malet = maletFor(beslut, mapparna);
  if (malet === null) {
    return null;
  }
  return {
    ...malet,
    status: "paborjad",
    filId: fil.id,
    namnFore: fil.namn,
    mappFore: fil.mapp,
    ...(taggar === null
      ? {}
      : {
          taggar: {
            genre: taggar.genrer[0] ?? null,
            artist: taggar.artister.length === 0 ? null : taggar.artister.join(", "),
            titel: taggar.titel,
          },
        }),
  };
};
