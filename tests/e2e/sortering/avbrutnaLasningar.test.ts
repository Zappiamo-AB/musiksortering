// Läsningar som pågår när körningen slutar avbryts hela vägen från ingången till Drives API, så att
// inget händer efter driftposten `slut` (T171, R15 punkt 3 i specs/002-sortering).
import { expect, test } from "vitest";

import { korJobbet } from "../../../src/ingangar/jobb.ts";
import { skapaDriveLasbar } from "../../../src/sortering/adaptrar/drive.ts";
import { posterna } from "../../hjalp/driftposter.ts";
import { ENHETEN } from "../../hjalp/driveIMinnet.ts";
import { LJUDFILEN, MAPPEN, StyrdVantan } from "../../hjalp/drivemiljo.ts";
import { drivesvar, FalsktDriveApi, type Storning } from "../../hjalp/falsktDriveApi.ts";
import { KONFIGURATIONEN } from "../../hjalp/jobbkorning.ts";
import { ljudfil } from "../../hjalp/ljudfiler.ts";
import { StalldKlocka } from "../../hjalp/provkorning.ts";
import { tillsDetArLugnt } from "../../hjalp/styrdLasare.ts";

const INNEHALLET = ljudfil("mp3", {
  egen: { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" },
});

const filen = (id: string) => ({
  ...LJUDFILEN,
  id,
  name: `${id}.mp3`,
  size: INNEHALLET.length.toString(),
});

const SORTERAT = { ...MAPPEN, id: "mapp-sorterat", name: "Sorterat" };

const anvandsInte = (): never => {
  throw new Error("en provkörning ändrar inget och frågar inte efter andra körningar");
};

/** Kör en provkörning med filerna a och b, där b väntar på ett omförsök när svaret för a kommer. */
const korMedVantandeLasning = async (svaretForA: (klocka: StalldKlocka) => Storning) => {
  const klocka = new StalldKlocka();
  const vantan = new StyrdVantan();
  const api = new FalsktDriveApi([MAPPEN, SORTERAT, filen("a"), filen("b")], INNEHALLET);
  api.storningPerFil.set("b", drivesvar(503));
  api.storningPerFil.set("a", async (fragan) => {
    await vantan.borjat;
    return svaretForA(klocka)(fragan);
  });
  const skrivet: string[] = [];

  const slutkod = await korJobbet({
    argument: ["--prov"],
    miljo: { DELAD_ENHET: ENHETEN, CLOUD_RUN_EXECUTION: "sortering-abc12" },
    klocka,
    konfiguration: KONFIGURATIONEN,
    skriv: (text) => {
      skrivet.push(text);
    },
    skapaDrive: (enhet, driftlogg) =>
      skapaDriveLasbar({ enhet, klient: api.klient(), vanta: vantan.vanta, driftlogg }),
    skapaFlyttandeDrive: anvandsInte,
    skapaKorningar: anvandsInte,
  });

  /** Antalet anrop till Drive och antalet poster i loggen just nu. */
  const laget = () => ({ anrop: api.anropen.length, poster: skrivet.length });
  return { slutkod, vantan, laget, sista: posterna(skrivet.join("")).at(-1) };
};

test.each([
  { fall: "ett fel från Drive", svaretForA: () => drivesvar(404), slutkod: 1 },
  {
    fall: "tidsbudgeten",
    svaretForA: (klocka: StalldKlocka) => () => {
      klocka.framMinuter(8);
      return undefined;
    },
    slutkod: 0,
  },
])(
  "en läsning som väntar på ett omförsök avbryts när $fall avslutar körningen",
  async ({ svaretForA, slutkod }) => {
    const korningen = await korMedVantandeLasning(svaretForA);
    const vidSlut = korningen.laget();
    const avbruten = korningen.vantan.avbruten();
    korningen.vantan.slapp();
    await tillsDetArLugnt();

    expect(korningen.slutkod).toBe(slutkod);
    expect(korningen.sista).toMatchObject({ logg: "drift", handelse: "slut", slutkod });
    expect({ avbruten, ...korningen.laget() }).toEqual({ avbruten: true, ...vidSlut });
  },
);
