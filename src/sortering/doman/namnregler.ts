// Reglerna för mapp- och filnamn (FR-008, R17 punkt 7 i specs/002-sortering).

/** Den längsta tillåtna längden på ett mapp- eller filnamn, i byte i UTF-8. */
export const NAMNETS_GRANS = 255;

const OTILLATNA_TECKEN = /[\\/<>:"?*|\p{Cc}]/gu;

const TECKNEN = new Intl.Segmenter("sv", { granularity: "grapheme" });

const KODAREN = new TextEncoder();

/** Längden i byte i UTF-8. */
export const langden = (text: string): number => KODAREN.encode(text).length;

/** Antalet tecken, räknat som JavaScripts `length` (FR-008b). */
export const antalTecken = (text: string): number => text.length;

/** Texten i NFC, med `_` i stället för varje otillåtet tecken. */
export const utanOtillatnaTecken = (text: string): string =>
  text.normalize("NFC").replace(OTILLATNA_TECKEN, "_");

/** Namnet efter FR-008: tecknen, blankstegen, och punkten och bindestrecket i början och slutet. */
export const tillatetNamn = (text: string): string =>
  utanOtillatnaTecken(text).trim().replace(/^[.-]/u, "_").replace(/\.$/u, "_");

/** Så många hela tecken från början som ryms i gränsen, som räknas i byte om inget annat mått anges. */
export const kortad = (text: string, grans: number, mattet = langden): string => {
  let kvar = "";
  let summan = 0;
  for (const { segment } of TECKNEN.segment(text)) {
    summan += mattet(segment);
    if (summan > grans) {
      break;
    }
    kvar += segment;
  }
  return kvar;
};

/** Mappens namn, högst 255 byte. */
export const mappnamnet = (text: string): string =>
  tillatetNamn(kortad(tillatetNamn(text), NAMNETS_GRANS));
