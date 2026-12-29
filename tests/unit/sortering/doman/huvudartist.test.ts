// Huvudartisten ur artistfältet (T070, R17 punkt 5, FR-014).
import { expect, test } from "vitest";

import { huvudartisten } from "../../../../src/sortering/doman/huvudartist.ts";

test.each([
  { artist: "Ture Turbot", namn: "Ture Turbot" },
  { artist: "Ture Turbot feat. Stig Spigg", namn: "Ture Turbot" },
  { artist: "Ture Turbot ft. Stig Spigg", namn: "Ture Turbot" },
  { artist: "Ture Turbot FEAT. Stig Spigg", namn: "Ture Turbot" },
  { artist: "Ture Turbot Ft. Stig Spigg", namn: "Ture Turbot" },
  { artist: "  Ture Turbot   feat. Stig Spigg", namn: "Ture Turbot" },
  { artist: "Ture Turbot (feat. Stig Spigg)", namn: "Ture Turbot" },
  { artist: "Ture Turbot (ft. Stig Spigg)", namn: "Ture Turbot" },
  { artist: "Ture Turbot ft. Stig Spigg feat. Gun Gädda", namn: "Ture Turbot" },
  { artist: "Ture Turbot feat. Stig Spigg ft. Gun Gädda", namn: "Ture Turbot" },
  { artist: "Ture & Stig", namn: "Ture & Stig" },
  { artist: "Ture Turbot featuring Stig Spigg", namn: "Ture Turbot featuring Stig Spigg" },
  { artist: "Ture Turbot feat Stig Spigg", namn: "Ture Turbot feat Stig Spigg" },
])("artisten '$artist' ger huvudartisten '$namn'", ({ artist, namn }) => {
  expect(huvudartisten(artist)).toEqual({ namn });
});
