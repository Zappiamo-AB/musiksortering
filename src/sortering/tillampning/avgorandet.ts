// Besluten för filerna i Osorterat, en i taget, och turordningen mellan dem (R15 punkt 5 och R26
// punkt 7 i specs/002-sortering). En låt vars beslut kan ändras av en ny genre skjuts upp tills de
// andra filerna är avgjorda. Då finns genrerna som körningen skapar. Ingen fil läses två gånger.
import {
  besluta,
  harOkandGenre,
  kanAndrasAvNyGenre,
  type Beslut,
  type Underlag,
} from "../doman/beslut.ts";
import { medGenren } from "../doman/genre.ts";
import type { Konfiguration } from "../doman/konfiguration.ts";
import { uppdateraIndex } from "../doman/platsindex.ts";
import type { Genomgang } from "./genomgang.ts";
import type { LastFil } from "./lasningen.ts";
import type { AvgjordFil } from "./revisionsrad.ts";

/** Genomför beslutet och svarar med det som gäller: `vanta` för en fil som hoppades över. */
export type Genomfor = (avgjord: AvgjordFil) => Promise<Beslut>;

/** Det som körningen har hunnit med, också när ett fel avbryter den. */
export interface Framsteg {
  readonly avgjorda: AvgjordFil[];
  /** Filerna i Osorterat som inte har fått något beslut. */
  kvar: number;
}

interface Avgorandevillkor {
  readonly konfiguration: Konfiguration;
  readonly genomfor: Genomfor;
  /** Antalet låtar i Sorterat som körningen slutar vid. Andra filer räknas inte. */
  readonly hogst: number;
  readonly tidenArSlut: () => boolean;
}

/** Vilka av de uppskjutna låtarna som står på tur. */
type Urval = (beslut: Beslut) => boolean;

const skaparGenre: Urval = (beslut) => beslut.typ === "flytta" && beslut.nyGenre !== undefined;

const alla: Urval = () => true;

/** Avgör filer mot indexet och genrerna, som uppdateras efter varje fil. */
const skapaAvgorare = (
  { konfiguration, genomfor, hogst, tidenArSlut }: Avgorandevillkor,
  genomgangen: Pick<Genomgang, "index" | "genremappar">,
  framsteg: Framsteg,
) => {
  let { index, genremappar } = genomgangen;
  let platserKvar = hogst;

  const underlagetFor = ({ fil, taggar, nu }: LastFil): Underlag => ({
    fil,
    undermappar: fil.undermappar,
    taggar,
    index,
    genremappar,
    konfiguration,
    nu,
  });

  const avgor = async ({ fil, taggar }: LastFil, beslutet: Beslut): Promise<void> => {
    const beslut = await genomfor({ fil, taggar, beslut: beslutet });
    index = uppdateraIndex(index, fil.id, beslut);
    if (beslutet.typ === "flytta") {
      // Mappen finns också när filen visade sig vara ändrad och hoppades över.
      genremappar = medGenren(genremappar, beslutet.plats.genre, skaparGenre(beslutet));
    }
    framsteg.avgjorda.push({ fil, taggar, beslut });
    framsteg.kvar -= 1;
    platserKvar -= Number(beslut.typ === "flytta");
  };

  return {
    /** Avgör filerna tills de är slut eller antalet är nått, och svarar med de uppskjutna. */
    avgorLasta: async (lasningen: AsyncIterable<LastFil>): Promise<readonly LastFil[]> => {
      const uppskjutna: LastFil[] = [];
      for await (const last of lasningen) {
        const underlaget = underlagetFor(last);
        const beslutet = besluta(underlaget);
        if (kanAndrasAvNyGenre(underlaget, beslutet)) {
          uppskjutna.push(last);
        } else {
          await avgor(last, beslutet);
        }
        if (platserKvar === 0) {
          break;
        }
      }
      return uppskjutna;
    },

    /**
     * Avgör de uppskjutna låtarna i urvalet på nytt, och svarar med resten. När antalet är nått är
     * bara de som fortfarande har en okänd genre på tur (FR-022a).
     */
    avgorUppskjutna: async (
      uppskjutna: readonly LastFil[],
      urvalet: Urval,
    ): Promise<readonly LastFil[]> => {
      const resten: LastFil[] = [];
      for (const last of uppskjutna) {
        const beslutet = besluta(underlagetFor(last));
        const arPaTur = platserKvar === 0 ? harOkandGenre : urvalet;
        if (!tidenArSlut() && arPaTur(beslutet)) {
          await avgor(last, beslutet);
        } else {
          resten.push(last);
        }
      }
      return resten;
    },
  };
};

/**
 * Avgör filerna i läsningens ordning och sedan de uppskjutna låtarna: först de som skapar en genre,
 * så att resten hittar den. Låtar som tiden eller antalet inte räcker till ligger kvar i Osorterat.
 */
export const avgorFilerna = async (
  lasningen: AsyncIterable<LastFil>,
  villkoren: Avgorandevillkor,
  genomgangen: Pick<Genomgang, "index" | "genremappar">,
  framsteg: Framsteg,
): Promise<void> => {
  const { avgorLasta, avgorUppskjutna } = skapaAvgorare(villkoren, genomgangen, framsteg);
  const uppskjutna = await avgorLasta(lasningen);
  const resten = await avgorUppskjutna(uppskjutna, skaparGenre);
  await avgorUppskjutna(resten, alla);
};
