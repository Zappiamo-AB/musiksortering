// Systemets tid.
import { setTimeout } from "node:timers/promises";

import type { Klocka } from "../tillampning/portar.ts";

export const systemklockan: Klocka = { nu: () => new Date() };

/** Väntar så länge. Signalen avbryter väntan med ett fel, så att timern inte håller jobbet igång. */
export const vanta = async (millisekunder: number, signal?: AbortSignal): Promise<void> => {
  await setTimeout(millisekunder, undefined, signal === undefined ? {} : { signal });
};
