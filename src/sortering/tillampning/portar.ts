// Portarna som körningen når omvärlden genom, och felen som får avsluta den
// (docs/doman/kontextkarta.md, avsnittet Portar i Sortering). Adaptrarna uppfyller dem.
import type { Dubblettkalla } from "../doman/beslut.ts";
import type { Filerna } from "../doman/konfiguration.ts";
import type { Musikfil } from "../doman/musikfil.ts";
import type { Sammanstallning } from "../doman/sammanstallning.ts";
import type { Skal } from "../doman/skal.ts";
import type { Taggar } from "../doman/taggar.ts";

/** Jobbets slutkoder (specs/002-sortering/contracts/jobbet.md): 0 är klar och 1 är fel. */
export type Slutkod = 0 | 1;

/** Ett anrop till Drive som misslyckades, utan id och adress. */
export interface Drivesvar {
  /** Metodens namn, till exempel `files.list`. */
  readonly anrop: string;
  /** HTTP-statusen, när det finns ett svar. */
  readonly status?: number | undefined;
}

/** Ett fel med en text som får stå i loggen: utan filnamn, id och adresser. */
export class Korningsfel extends Error {
  override readonly name: string = "Korningsfel";
}

/** Drive svarade med ett fel, eller inte alls, och anropet görs inte om. */
export class Drivefel extends Korningsfel implements Drivesvar {
  override readonly name = "Drivefel";
  readonly anrop: string;
  readonly status: number | undefined;

  constructor({ anrop, status }: Drivesvar) {
    super(
      status === undefined
        ? `Drive gav inget fullständigt svar på ${anrop}`
        : `Drive svarade med HTTP ${status.toString()} på ${anrop}`,
    );
    this.anrop = anrop;
    this.status = status;
  }
}

/**
 * Byten från `start` till och med `slut`. Ger alla byten, eller kastar ett fel. En läsning som
 * signalen avbryter kastar ett fel utan att göras om.
 */
export type LasIntervall = (
  id: string,
  start: number,
  slut: number,
  signal?: AbortSignal,
) => Promise<Uint8Array>;

/** Den delade enheten i Drive, utan något som ändrar den. */
export interface DriveLasbar {
  /** Alla filer och mappar i enheten, utom det som ligger i papperskorgen. */
  readonly lista: () => Promise<readonly Musikfil[]>;
  readonly lasIntervall: LasIntervall;
}

export interface NyMapp {
  readonly namn: string;
  /** Id för mappen som den nya ska ligga i. */
  readonly foralder: string;
  /** Om mappen märks som en skapad genre i samma anrop (R26 punkt 5). */
  readonly skapadGenre?: boolean;
}

/** Filens nya läge i Drive. Mapparna anges med sina id. */
export interface Flytt {
  readonly id: string;
  /** Mappen som filen ligger i. Ligger den inte där ger flytten ett fel, och filen är orörd. */
  readonly fran: string;
  readonly till: string;
  readonly namn: string;
  /** Filens ändringsdatum före flytten, som den behåller (FR-005a). */
  readonly andrad: Date;
  /** Platsens text, för märkningen av en fil som läggs i Sorterat. */
  readonly plats?: string;
}

/** Den delade enheten i Drive. Ingen metod raderar, skriver över eller lägger i papperskorgen. */
export interface Drive extends DriveLasbar {
  /** Filens uppgifter nu, eller null när den ligger i papperskorgen. */
  readonly lasFil: (id: string) => Promise<Musikfil | null>;
  /** Skapar mappen och svarar med dess id. */
  readonly skapaMapp: (mappen: NyMapp) => Promise<string>;
  /** Märker en mapp som finns som en skapad genre, utan att ändra något annat. */
  readonly markaSomGenre: (id: string) => Promise<void>;
  /** Flyttar filen i ett enda anrop och svarar med dess uppgifter efteråt. */
  readonly flytta: (flytten: Flytt) => Promise<Musikfil>;
}

/** Jobbets körningar i Cloud Run. */
export interface Korningar {
  /** Om en annan körning än den egna pågår. Kastar ett Korningsfel när det inte går att avgöra. */
  readonly annanPagar: () => Promise<boolean>;
}

export type FilAttLasa = Pick<Musikfil, "id" | "namn" | "storlek">;

export interface Tagglasare {
  /**
   * Taggarna, eller null när filen inte går att tolka eller har ett annat format än ändelsen
   * säger. Ett fel från Drive kastas vidare. Signalen avbryter läsningen.
   */
  readonly las: (fil: FilAttLasa, signal?: AbortSignal) => Promise<Taggar | null>;
}

export interface Klocka {
  readonly nu: () => Date;
}

export interface Konfigurationslasare {
  /** Filernas innehåll, okontrollerat. Kastar ett fel när en fil saknas eller inte är JSON. */
  readonly las: () => Promise<Filerna>;
}

/** En rad i revisionsloggen (specs/002-sortering/contracts/revisionslogg.md). */
export interface Revisionsrad {
  readonly handelse: "flytt" | "manuell" | "dubblett";
  readonly status: "paborjad" | "klar";
  readonly filId: string;
  readonly namnFore: string;
  readonly namnEfter: string;
  /** Sökvägarna från enhetens rot. */
  readonly mappFore: string;
  readonly mappEfter: string;
  /** Som de stod i filen. Utelämnas när de inte lästes eller inte gick att tolka. */
  readonly taggar?: {
    readonly genre: string | null;
    readonly artist: string | null;
    readonly titel: string | null;
  };
  /** Bara för `manuell` och `dubblett`. */
  readonly skal?: Skal;
  /** Bara för `dubblett`: filen i Sorterat med samma innehåll (FR-010). */
  readonly dubblettAv?: Dubblettkalla;
  /** Bara för `flytt`, när låten skapar genren: genrens namn (R26 punkt 8). */
  readonly nyGenre?: string;
}

export interface Revisionslogg {
  readonly rad: (raden: Revisionsrad) => void;
  readonly sammanstallning: (sammanstallningen: Sammanstallning) => void;
}

/** Ett omförsök mot Drive, med numret i ordningen från 1. */
export interface Omforsok extends Drivesvar {
  readonly forsok: number;
}

/** Felet som avslutar körningen, med anropet när ett anrop orsakade det. */
export interface Felpost extends Partial<Drivesvar> {
  readonly fel: string;
}

export interface Driftlogg {
  readonly omforsok: (omforsoket: Omforsok) => void;
  readonly fel: (felet: Felpost) => void;
}
