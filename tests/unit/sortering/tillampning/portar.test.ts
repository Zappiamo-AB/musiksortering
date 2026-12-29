// Provkörningen får bara porten `DriveLasbar`, som saknar metoder som ändrar Drive (T076,
// R16 punkt 3 och R19 punkt 3). Typerna prövas av `make typkontroll` och anropen när testet körs.
import { expect, expectTypeOf, test } from "vitest";

import type { DriveLasbar } from "../../../../src/sortering/tillampning/portar.ts";
import type { DriveIMinnet } from "../../../hjalp/driveIMinnet.ts";
import {
  driveMed,
  korProvkorningen,
  ljudfilen,
  type Portarna,
} from "../../../hjalp/provkorning.ts";

/** Metoderna i porten, som alla bara läser. */
const LASANDE = ["lasIntervall", "lista"];

/** Samma Drive, som antecknar namnet på varje metod som körningen tar i. */
const bevakad = (drive: DriveIMinnet, tagna: Set<string>): DriveIMinnet =>
  new Proxy(drive, {
    get: (malet, namn) => {
      tagna.add(String(namn));
      const vardet: unknown = Reflect.get(malet, namn, malet);
      return typeof vardet === "function" ? (vardet.bind(malet) as unknown) : vardet;
    },
  });

test("provkörningen får bara porten DriveLasbar och tar bara i metoder som läser", async () => {
  expectTypeOf<keyof DriveLasbar>().toEqualTypeOf<"lista" | "lasIntervall">();
  expectTypeOf<Portarna["drive"]>().toEqualTypeOf<DriveLasbar>();
  const tagna = new Set<string>();

  const { rader } = await korProvkorningen({
    drive: bevakad(driveMed(ljudfilen("natt")), tagna),
  });

  expect(rader).toHaveLength(1);
  expect(tagna).toContain("lista");
  expect(LASANDE).toEqual(expect.arrayContaining([...tagna]));
});
