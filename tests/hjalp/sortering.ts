// Påhittade musikfiler, taggar och en konfiguration för domänens enhetstester
// (specs/002-sortering/data-model.md och contracts/konfiguration.md).
import type { Konfiguration } from "../../src/sortering/doman/konfiguration.ts";
import type { Musikfil } from "../../src/sortering/doman/musikfil.ts";
import type { Sorteringsplats } from "../../src/sortering/doman/sorteringsplats.ts";
import type { Taggar } from "../../src/sortering/doman/taggar.ts";

/** Körningens tid i enhetstesterna. */
export const NU = new Date("2027-01-10T08:00:00Z");

/** En genrelista för enhetstesterna, utan regler. Ägarens lista står i `config/sortering/`. */
export const GENRER = { genrer: ["House", "Lounge", "Pop", "EDM", "Disco"], regler: [] };

/** Innehållet i `installningar.json` i contracts/konfiguration.md. */
export const INSTALLNINGAR = {
  mappar: {
    osorterat: "Osorterat",
    sorterat: "Sorterat",
    manuell: "Manuell hantering",
    dubbletter: "Dubbletter",
  },
  schema: {
    intervallMinuter: 10,
    pausFran: "03:00",
    pausTill: "07:00",
    tidszon: "Europe/Stockholm",
  },
  vantetidMinuter: 5,
  tidsbudgetMinuter: 8,
  kontrolleraISorteratPerKorning: 200,
  ljudandelser: ["mp3", "flac", "m4a", "aac", "aif", "aiff", "wav", "ogg"],
  zip: { packatMaxGiB: 2, uppackatMaxGiB: 4, posterMax: 500 },
};

export const KONFIGURATION: Konfiguration = {
  genrelista: GENRER,
  installningar: INSTALLNINGAR,
};

/** Sorteringsplatsen i US1 scenario 1. */
export const PLATSEN: Sorteringsplats = {
  genre: { namn: "House" },
  artistmapp: "Ture Turbot",
  filnamn: { namn: "Ture Turbot - Natt i Linköping.mp3", andelse: "mp3" },
};

/** Taggarna i US1 scenario 1, med fälten som testet ändrar. */
export const taggarna = (andrade: Partial<Taggar> = {}): Taggar => ({
  genrer: ["House"],
  artister: ["Ture Turbot"],
  titel: "Natt i Linköping",
  ...andrade,
});

/** Filen `natt.mp3` i Osorterat, ändrad 2014, med fälten som testet ändrar. */
export const enFil = (andrade: Partial<Musikfil> = {}): Musikfil => ({
  id: "fil-natt",
  namn: "natt.mp3",
  mimeTyp: "audio/mpeg",
  foralder: "mapp-osorterat",
  md5: "0123456789abcdef0123456789abcdef",
  storlek: 1_000,
  skapad: new Date("2027-01-09T12:00:00Z"),
  andrad: new Date("2014-06-01T12:00:00Z"),
  markning: {},
  ...andrade,
});
