// Genomgången: mapparna i enhetens rot, filerna i Osorterat, indexet och de skapade genrerna, ur en
// enda listning av den delade enheten (R15 punkt 6, R20 punkt 5 och R26 punkt 6 i
// specs/002-sortering).
import { arMarktSomGenre, type Genremappar } from "../doman/genre.ts";
import type { Installningar } from "../doman/konfiguration.ts";
import type { Musikfil } from "../doman/musikfil.ts";
import { iOrdning } from "../doman/ordning.ts";
import { jamforbar, skapaIndex, type Index } from "../doman/platsindex.ts";
import { Korningsfel } from "./portar.ts";

/** En fil med mappen den ligger i. */
export interface FilIMapp extends Musikfil {
  /** Sökvägen från enhetens rot. */
  readonly mapp: string;
  /**
   * Namnen på mapparna mellan den genomgångna mappen, till exempel Osorterat, och filen, den
   * yttersta först. De delas inte ur `mapp`, eftersom Drive tillåter `/` i ett mappnamn.
   */
  readonly undermappar: readonly string[];
}

export interface Genomgang {
  readonly osorterat: readonly FilIMapp[];
  readonly index: Index;
  /** Mapparna som filer flyttas till: sökvägen från enhetens rot, i NFC, och mappens id. */
  readonly mappar: ReadonlyMap<string, string>;
  readonly genremappar: Genremappar;
}

export interface Enheten {
  readonly id: string;
  readonly innehall: readonly Musikfil[];
}

interface Mapp {
  readonly id: string;
  readonly sokvag: string;
}

/** Det som ligger direkt i mappen med id:t. */
type Barnen = (id: string) => readonly Musikfil[];

const MAPPTYPEN = "application/vnd.google-apps.folder";

const arMapp = ({ mimeTyp }: Musikfil): boolean => mimeTyp === MAPPTYPEN;

const barnenUr = (innehall: readonly Musikfil[]): Barnen => {
  const perForalder = Map.groupBy(innehall, ({ foralder }) => foralder);
  return (id) => perForalder.get(id) ?? [];
};

/** Mappen med namnet i enhetens rot, eller undefined när den saknas. */
const mappIRoten = (roten: readonly Musikfil[], namn: string): Mapp | undefined => {
  const [mappen, enTill] = roten.filter((en) => arMapp(en) && en.namn === namn);
  if (enTill !== undefined) {
    throw new Korningsfel(`mappen ${namn} finns flera gånger i enhetens rot`);
  }
  return mappen === undefined ? undefined : { id: mappen.id, sokvag: namn };
};

/** Osorterat och Sorterat skapas aldrig: saknas de är det fel enhet eller ett ändrat namn. */
const kravdMapp = (roten: readonly Musikfil[], namn: string): Mapp => {
  const mappen = mappIRoten(roten, namn);
  if (mappen === undefined) {
    throw new Korningsfel(`mappen ${namn} saknas i enhetens rot`);
  }
  return mappen;
};

/** Filerna i mappen och i alla dess undermappar, utan mapparna själva. */
const filernaUnder = (
  barnen: Barnen,
  { id, sokvag }: Mapp,
  undermappar: readonly string[] = [],
): readonly FilIMapp[] =>
  barnen(id).flatMap((ett) =>
    arMapp(ett)
      ? filernaUnder(barnen, { id: ett.id, sokvag: `${sokvag}/${ett.namn}` }, [
          ...undermappar,
          ett.namn,
        ])
      : [{ ...ett, mapp: sokvag, undermappar }],
  );

/**
 * Mapparna direkt i mappen, den som skapades först först. En mapp med `/` i namnet är inte med,
 * eftersom dess sökväg skulle se ut som två nivåer.
 */
const undermapparna = (barnen: Barnen, id: string): readonly Musikfil[] =>
  iOrdning(barnen(id).filter((ett) => arMapp(ett) && !ett.namn.includes("/")));

/** Mappen och alla dess undermappar. Av mappar med samma sökväg kommer den som skapades först först. */
const mapparnaUnder = (barnen: Barnen, mappen: Mapp): readonly Mapp[] => [
  mappen,
  ...undermapparna(barnen, mappen.id).flatMap(({ id, namn }) =>
    mapparnaUnder(barnen, { id, sokvag: `${mappen.sokvag}/${namn}` }),
  ),
];

/** Mappens id per sökväg. Den första mappen med en sökväg gäller. */
const idPerSokvag = (mapparna: readonly Mapp[]): ReadonlyMap<string, string> =>
  new Map(mapparna.toReversed().map(({ id, sokvag }) => [jamforbar(sokvag), id]));

/** Mapparna i Sorterat och en nivå ned, där en genre kan ligga (R26 punkt 6). */
const genremapparnaI = (barnen: Barnen, sorterat: Mapp): Genremappar => {
  const mapparna = iOrdning(
    undermapparna(barnen, sorterat.id).flatMap((yttre) => [
      { ...yttre, genre: yttre.namn },
      ...undermapparna(barnen, yttre.id).map((inre) => ({
        ...inre,
        genre: `${yttre.namn}/${inre.namn}`,
      })),
    ]),
  );
  return {
    skapade: mapparna.filter(arMarktSomGenre).map(({ genre }) => genre),
    mappar: mapparna.map(({ genre }) => genre),
  };
};

/** Namnen direkt i mappen. En mapp som saknas har inga upptagna namn. */
const namnenI = (barnen: Barnen, mappen: Mapp | undefined): readonly string[] =>
  mappen === undefined ? [] : barnen(mappen.id).map(({ namn }) => namn);

/** Kastar ett Korningsfel när en mapp i roten saknas eller finns flera gånger. */
export const gaIgenom = (enheten: Enheten, namnen: Installningar["mappar"]): Genomgang => {
  const barnen = barnenUr(enheten.innehall);
  const roten = barnen(enheten.id);
  const osorterat = kravdMapp(roten, namnen.osorterat);
  const sorterat = kravdMapp(roten, namnen.sorterat);
  const manuell = mappIRoten(roten, namnen.manuell);
  const dubbletter = mappIRoten(roten, namnen.dubbletter);

  return {
    osorterat: filernaUnder(barnen, osorterat),
    index: skapaIndex({
      // Nyckeln är sökvägen under Sorterat, som i `nyckeln` för en sorteringsplats.
      // I ordning, så att den som skapades först gäller av flera filer med samma MD5 (FR-003a).
      platser: iOrdning(filernaUnder(barnen, sorterat)).map(({ id, namn, mapp, md5 }) => ({
        nyckel: `${mapp}/${namn}`.slice(sorterat.sokvag.length + 1),
        filId: id,
        md5,
      })),
      manuell: namnenI(barnen, manuell),
      dubbletter: namnenI(barnen, dubbletter),
    }),
    mappar: idPerSokvag(
      [sorterat, manuell, dubbletter].flatMap((mappen) =>
        mappen === undefined ? [] : mapparnaUnder(barnen, mappen),
      ),
    ),
    genremappar: genremapparnaI(barnen, sorterat),
  };
};
