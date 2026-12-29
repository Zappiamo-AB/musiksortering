// Systemets tid.
import type { Klocka } from "../tillampning/portar.ts";

export const systemklockan: Klocka = { nu: () => new Date() };
