// Kontroller av fälten i en konfigurationsfil. Varje kontroll ger en mening per fel, och ingen
// mening när värdet är rätt. Ett okänt fält är ett fel (R20 punkt 3 i specs/002-sortering).

/** Kontrollerar värdet på platsen, till exempel `genrer.json: regler[0]`. */
export type Kontroll = (varde: unknown, plats: string) => readonly string[];

/** Kontrollen av ett värde utan egna fält. */
const enkel =
  (arRatt: (varde: unknown) => boolean, vad: string): Kontroll =>
  (varde, plats) =>
    arRatt(varde) ? [] : [`${plats} ska vara ${vad}`];

export const text = enkel((varde) => typeof varde === "string", "en text");

export const antal = enkel(
  (varde) => Number.isInteger(varde) && Number(varde) >= 0,
  "ett heltal som inte är negativt",
);

export const lista =
  (kontrollera: Kontroll): Kontroll =>
  (varde, plats) =>
    Array.isArray(varde)
      ? varde.flatMap((ett: unknown, nummer) => kontrollera(ett, `${plats}[${nummer.toString()}]`))
      : [`${plats} ska vara en lista`];

const arObjekt = (varde: unknown): varde is Readonly<Record<string, unknown>> =>
  typeof varde === "object" && varde !== null && !Array.isArray(varde);

export const objekt =
  (falten: Readonly<Record<string, Kontroll>>): Kontroll =>
  (varde, plats) => {
    if (!arObjekt(varde)) {
      return [`${plats} ska vara ett objekt`];
    }
    const okanda = Object.keys(varde)
      .filter((namn) => !Object.hasOwn(falten, namn))
      .map((namn) => `${plats} har det okända fältet ${namn}`);
    const kanda = Object.entries(falten).flatMap(([namn, kontrollera]) =>
      Object.hasOwn(varde, namn)
        ? kontrollera(varde[namn], `${plats}.${namn}`)
        : [`${plats} saknar fältet ${namn}`],
    );
    return [...okanda, ...kanda];
  };
