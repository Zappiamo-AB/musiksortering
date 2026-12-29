// Nästa schemalagda körning (R15 punkt 1 i specs/002-sortering, FR-002). Schemat är samma data som
// OpenTofu bygger cron-uttrycket av.
import type { Schema } from "./konfiguration.ts";

const MS_PER_MINUT = 60_000;
const TIMMAR_PER_DYGN = 24;

/** Timmen och minuten i en text som `08:03`. */
const timmen = (klockslag: string): number => Number(klockslag.slice(0, 2));
const minuten = (klockslag: string): number => Number(klockslag.slice(3, 5));

/** Hur många timmar efter början som timmen infaller, också över midnatt. */
const timmarEfter = (borjan: number, timme: number): number =>
  (timme - borjan + TIMMAR_PER_DYGN) % TIMMAR_PER_DYGN;

/** Den första körningen efter tiden, enligt klockan i schemats tidszon. */
export const nastaKorning = (schema: Schema, efter: Date): Date => {
  const klockan = new Intl.DateTimeFormat("sv-SE", {
    timeZone: schema.tidszon,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const pausFran = timmen(schema.pausFran);
  const pausTimmar = timmarEfter(pausFran, timmen(schema.pausTill));
  const arKorning = (tid: number): boolean => {
    const klockslag = klockan.format(tid);
    return (
      minuten(klockslag) % schema.intervallMinuter === 0 &&
      timmarEfter(pausFran, timmen(klockslag)) >= pausTimmar
    );
  };

  // Minut för minut, så att en övergång till eller från sommartid inte behöver en egen regel.
  let tid = (Math.floor(efter.getTime() / MS_PER_MINUT) + 1) * MS_PER_MINUT;
  while (!arKorning(tid)) {
    tid += MS_PER_MINUT;
  }
  return new Date(tid);
};
