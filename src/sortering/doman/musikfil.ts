// En fil i den delade enheten (specs/002-sortering/data-model.md, avsnittet Entiteter).

export interface Musikfil {
  /** Drives id, som är filens identitet. */
  readonly id: string;
  readonly namn: string;
  readonly mimeTyp: string;
  /** Mappens id i Drive. */
  readonly foralder: string;
  /** Saknas för filer utan eget innehåll, till exempel ett Google-dokument. */
  readonly md5: string | null;
  /** I byte. */
  readonly storlek: number;
  readonly skapad: Date;
  readonly andrad: Date;
  /** Egenskaperna som tjänsten har satt på filen (`appProperties` i Drive). */
  readonly markning: Readonly<Record<string, string>>;
}
