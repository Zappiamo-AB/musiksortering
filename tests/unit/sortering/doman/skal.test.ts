// Skälens typer och texter (T070, specs/002-sortering/contracts/revisionslogg.md).
import { expect, test } from "vitest";

import {
  dubblettAv,
  INTE_LJUD,
  krockMed,
  okandGenre,
  OTOLKBAR,
  saknas,
} from "../../../../src/sortering/doman/skal.ts";
import { PLATSEN } from "../../../hjalp/sortering.ts";

test.each([
  { skal: INTE_LJUD, typ: "inte-ljud", text: "inte ett ljudformat" },
  { skal: saknas("genre"), typ: "saknas", text: "genre saknades" },
  { skal: saknas("artist"), typ: "saknas", text: "artist saknades" },
  { skal: saknas("titel"), typ: "saknas", text: "titel saknades" },
  { skal: okandGenre("Polka"), typ: "okand-genre", text: "okänd genre: Polka" },
  {
    skal: krockMed(PLATSEN),
    typ: "krock",
    text: "krock med House/Ture Turbot - Natt i Linköping.mp3",
  },
  {
    skal: dubblettAv("House/Ture Turbot - Natt i Linköping.mp3"),
    typ: "dubblett",
    text: "dubblett av House/Ture Turbot - Natt i Linköping.mp3",
  },
  { skal: OTOLKBAR, typ: "otolkbar", text: "går inte att tolka" },
])("skälet $typ har texten '$text'", ({ skal, typ, text }) => {
  expect(skal).toEqual({ typ, text });
});
