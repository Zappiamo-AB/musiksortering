// Besluten för filerna i Osorterat, en i taget, och turordningen mellan dem (R15 punkt 5 och R26
// punkt 7 i specs/002-sortering). En låt vars beslut kan ändras av en ny genre skjuts upp tills de
// andra filerna är avgjorda. Då finns genrerna som körningen skapar. En låt som vill ha samma plats som
// en uppskjuten låt före den skjuts också upp. Ingen fil läses två gånger.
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
import { nyckeln } from "../doman/sorteringsplats.ts";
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
  /** Då slutar läsningen om låtar är uppskjutna, så att de hinner avgöras. */
  readonly halvaTidenHarGatt: () => boolean;
}

/** Vilka av de uppskjutna låtarna som står på tur. */
type Urval = (beslut: Beslut) => boolean;

const skaparGenre: Urval = (beslut) => beslut.typ === "flytta" && beslut.nyGenre !== undefined;

const alla: Urval = () => true;

/** Låtarna som är uppskjutna, i ordning, och platserna som de skulle få med genrerna som finns nu. */
const skapaUppskjutna = (beslutaNu: (last: LastFil) => Beslut) => {
  const latarna: LastFil[] = [];
  const platserna = new Set<string>();

  const laggPlatsen = (last: LastFil): void => {
    const beslut = beslutaNu(last);
    if (beslut.typ === "flytta") {
      platserna.add(nyckeln(beslut.plats));
    }
  };

  return {
    latarna: latarna as readonly LastFil[],
    skjutUpp: (last: LastFil): void => {
      latarna.push(last);
      laggPlatsen(last);
    },
    villHaSammaPlats: (beslut: Beslut): boolean =>
      beslut.typ === "flytta" && platserna.has(nyckeln(beslut.plats)),
    /** Platserna räknas bara om när beslutet skapade en genre, som kan ge låtarna andra platser. */
    uppdateraPlatserna: (beslut: Beslut): void => {
      if (skaparGenre(beslut)) {
        platserna.clear();
        latarna.forEach(laggPlatsen);
      }
    },
  };
};

/** Avgör filer mot indexet och genrerna, som uppdateras efter varje fil. */
const skapaAvgorare = (
  { konfiguration, genomfor, hogst, tidenArSlut, halvaTidenHarGatt }: Avgorandevillkor,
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
    /**
     * Avgör filerna och svarar med de uppskjutna. Slutar när filerna är slut, antalet är nått eller
     * halva tiden har gått och låtar är uppskjutna.
     */
    avgorLasta: async (lasningen: AsyncIterable<LastFil>): Promise<readonly LastFil[]> => {
      const uppskjutna = skapaUppskjutna((last) => besluta(underlagetFor(last)));
      const arKlar = (): boolean =>
        platserKvar === 0 || (uppskjutna.latarna.length > 0 && halvaTidenHarGatt());
      for await (const last of lasningen) {
        const underlaget = underlagetFor(last);
        const beslutet = besluta(underlaget);
        if (kanAndrasAvNyGenre(underlaget, beslutet) || uppskjutna.villHaSammaPlats(beslutet)) {
          uppskjutna.skjutUpp(last);
        } else {
          await avgor(last, beslutet);
          uppskjutna.uppdateraPlatserna(beslutet);
        }
        if (arKlar()) {
          break;
        }
      }
      return uppskjutna.latarna;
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
