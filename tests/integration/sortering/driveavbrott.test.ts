// En läsning i Drive som avbryts när körningen slutar: inget omförsök, ingen driftpost och inget
// anrop kvar som håller jobbet igång (T171, R15 punkt 3 i specs/002-sortering).
import { expect, test } from "vitest";

import { skapaDriveLasbar } from "../../../src/sortering/adaptrar/drive.ts";
import { enDrivemiljo, LJUDFILEN, StyrdVantan } from "../../hjalp/drivemiljo.ts";
import { drivesvar, FalsktDriveApi, hanger, type Storning } from "../../hjalp/falsktDriveApi.ts";

/** Börjar läsa ett byteintervall när det första svaret är störningen. Testet styr väntan. */
const borjaLasa = (storning: Storning, avbrytaren: AbortController) => {
  const api = new FalsktDriveApi([LJUDFILEN], Buffer.from("0123456789"));
  const paborjat = Promise.withResolvers<undefined>();
  api.storningar.push((fragan) => {
    paborjat.resolve(undefined);
    return storning(fragan);
  });
  const vantan = new StyrdVantan();
  const { miljon, omforsoken } = enDrivemiljo(api, vantan.vanta);
  const lasningen = Promise.allSettled([
    skapaDriveLasbar(miljon).lasIntervall("fil-natt", 0, 3, avbrytaren.signal),
  ]);

  /** Det som har hänt när läsningen har slutat. */
  const slutet = async () => {
    const [{ status }] = await lasningen;
    return { status, omforsok: omforsoken.length, anrop: api.anropen.length };
  };
  return { vantan, slutet, paborjat: paborjat.promise };
};

test("en läsning som avbryts under väntan görs inte om, och väntan avbryts", async () => {
  const avbrytaren = new AbortController();
  const { vantan, slutet } = borjaLasa(drivesvar(503), avbrytaren);
  await vantan.borjat;

  avbrytaren.abort();
  const avbruten = vantan.avbruten();
  vantan.slapp();

  expect({ avbruten, ...(await slutet()) }).toEqual({
    avbruten: true,
    status: "rejected",
    omforsok: 1,
    anrop: 1,
  });
});

test("ett anrop utan svar avbryts direkt, utan omförsök och utan driftpost", async () => {
  const avbrytaren = new AbortController();
  const { slutet, paborjat } = borjaLasa(hanger, avbrytaren);
  await paborjat;

  avbrytaren.abort();

  expect(await slutet()).toEqual({ status: "rejected", omforsok: 0, anrop: 1 });
}, 1_000);

test("en läsning som redan är avbruten når aldrig Drive", async () => {
  const avbrytaren = new AbortController();
  avbrytaren.abort();

  const { slutet } = borjaLasa(() => undefined, avbrytaren);

  expect(await slutet()).toEqual({ status: "rejected", omforsok: 0, anrop: 0 });
});
