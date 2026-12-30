// Adaptern för pågående körningar mot en falsk Cloud Run (T077, R15 punkt 4 i specs/002-sortering).
import { auth } from "@googleapis/drive";
import { expect, test } from "vitest";

import { skapaKorningar, skapaKorningsklient } from "../../../src/sortering/adaptrar/korningar.ts";
import { Korningsfel } from "../../../src/sortering/tillampning/portar.ts";
import {
  FalskCloudRun,
  ingetMolnsvar,
  JOBBET,
  MOLNETS_TEXT,
  molnsvar,
  type EnKorning,
} from "../../hjalp/falskCloudRun.ts";

const DEN_EGNA = { namn: "sortering-abc12", klar: false };
const EN_KLAR = { namn: "sortering-klar1", klar: true };
const EN_PAGAENDE = { namn: "sortering-pagar", klar: false };

const adapternMot = (molnet: FalskCloudRun) =>
  skapaKorningar({ ...JOBBET, klient: molnet.klient() });

interface Fallet {
  readonly fall: string;
  readonly sidorna: readonly (readonly EnKorning[])[];
  readonly vantat: boolean;
}

test.each<Fallet>([
  { fall: "bara den egna körningen pågår", sidorna: [[DEN_EGNA, EN_KLAR]], vantat: false },
  { fall: "svaret inte har några körningar", sidorna: [[]], vantat: false },
  { fall: "en annan körning pågår", sidorna: [[DEN_EGNA, EN_PAGAENDE, EN_KLAR]], vantat: true },
  {
    fall: "en körning vars namn börjar som den egnas pågår",
    sidorna: [[DEN_EGNA, { namn: "sortering-abc123", klar: false }]],
    vantat: true,
  },
  {
    fall: "en annan körning på nästa sida pågår",
    sidorna: [[DEN_EGNA, EN_KLAR], [EN_PAGAENDE]],
    vantat: true,
  },
])("en annan körning pågår är $vantat när $fall", async ({ sidorna, vantat }) => {
  const molnet = new FalskCloudRun(sidorna);

  expect(await adapternMot(molnet).annanPagar()).toBe(vantat);
  expect(new Set(molnet.metoderna)).toEqual(new Set(["GET"]));
});

test.each([
  { fall: "403", storning: molnsvar(403) },
  { fall: "404", storning: molnsvar(404) },
  { fall: "503", storning: molnsvar(503) },
  { fall: "inget svar alls", storning: ingetMolnsvar },
])("en fråga som slutar med $fall ger ett fel som går att logga", async ({ storning }) => {
  const molnet = new FalskCloudRun([[DEN_EGNA]], storning);

  const [utfallet] = await Promise.allSettled([adapternMot(molnet).annanPagar()]);

  const felet: unknown = utfallet.status === "rejected" ? utfallet.reason : undefined;
  expect(felet).toBeInstanceOf(Korningsfel);
  const hemligt = [JOBBET.projekt, JOBBET.korning, "googleapis", MOLNETS_TEXT];
  expect(hemligt.filter((texten) => String(felet).includes(texten))).toEqual([]);
});

test("klienten är jobbets eget konto med rätten för Cloud Run och inte för Drive", () => {
  const klienten = skapaKorningsklient();

  expect(klienten).toBeInstanceOf(auth.Compute);
  expect(klienten).toMatchObject({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
});
