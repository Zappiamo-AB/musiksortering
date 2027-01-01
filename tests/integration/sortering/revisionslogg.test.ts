// Revisionsraderna och sammanställningen i adaptern logg.ts, i formatet i
// specs/002-sortering/contracts/revisionslogg.md (T077).
import { expect, test } from "vitest";

import { skapaRevisionslogg } from "../../../src/sortering/adaptrar/logg.ts";
import { posterna, revisionspost, sammanstallningspost } from "../../hjalp/driftposter.ts";

const KORNINGEN = { korning: "sortering-abc12", prov: true };

const enRevisionslogg = () => {
  const skrivet: string[] = [];
  const logg = skapaRevisionslogg({
    ...KORNINGEN,
    nu: () => new Date("2027-01-10T08:00:03Z"),
    skriv: (text) => {
      skrivet.push(text);
    },
  });
  return { logg, skrivet };
};

type Loggen = ReturnType<typeof enRevisionslogg>["logg"];
type Rad = Parameters<Loggen["rad"]>[0];
type Sammanstallningen = Parameters<Loggen["sammanstallning"]>[0];

/** Exemplet i kontraktet, som raden ser ut före flytten. */
const FLYTTEN: Rad = {
  handelse: "flytt",
  status: "paborjad",
  filId: "1AbC",
  namnFore: "natt.mp3",
  namnEfter: "Ture Turbot - Natt i Linköping.mp3",
  mappFore: "Osorterat",
  mappEfter: "Sorterat/House",
  taggar: { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" },
};

test("en flytt har de gemensamma fälten och radens egna, och inga andra fält", () => {
  const { logg, skrivet } = enRevisionslogg();

  logg.rad(FLYTTEN);

  expect(posterna(skrivet.join(""))).toEqual([revisionspost(KORNINGEN, FLYTTEN)]);
});

test("en rad till Manuell hantering har skälets typ och text", () => {
  const { logg, skrivet } = enRevisionslogg();
  const skal = { typ: "okand-genre", text: "okänd genre: Polka" } as const;

  logg.rad({ ...FLYTTEN, handelse: "manuell", mappEfter: "Manuell hantering", skal });

  expect(posterna(skrivet.join(""))).toEqual([
    expect.objectContaining({ logg: "revision", handelse: "manuell", skal }),
  ]);
});

test("en rad till Dubbletter har skälet och filen som den är en dubblett av", () => {
  const { logg, skrivet } = enRevisionslogg();
  const raden: Rad = {
    ...FLYTTEN,
    handelse: "dubblett",
    namnEfter: "natt.mp3",
    mappEfter: "Dubbletter",
    skal: { typ: "dubblett", text: "dubblett av House/Ture Turbot - Natt i Linköping.mp3" },
    dubblettAv: {
      filId: "3GhI",
      sokvag: "Sorterat/House/Ture Turbot - Natt i Linköping.mp3",
    },
  };

  logg.rad(raden);

  expect(posterna(skrivet.join(""))).toEqual([revisionspost(KORNINGEN, raden)]);
});

interface Sammanstallningsfallet {
  readonly fall: string;
  readonly severity: "INFO" | "ERROR";
  readonly sammanstallningen: Sammanstallningen;
}

test.each<Sammanstallningsfallet>([
  {
    fall: "en körning som är klar",
    severity: "INFO",
    sammanstallningen: {
      flyttade: 3,
      manuell: [
        {
          filId: "1AbC",
          namn: "polka.mp3",
          skal: { typ: "okand-genre", text: "okänd genre: Polka" },
        },
      ],
      dubbletter: [
        {
          filId: "2DeF",
          namn: "natt (1).mp3",
          dubblettAv: {
            filId: "3GhI",
            sokvag: "Sorterat/House/Ture Turbot - Natt i Linköping.mp3",
          },
        },
      ],
      vantar: 2,
      kvar: 4,
      utfall: "klar",
    },
  },
  {
    fall: "en körning som avstod för att en annan pågick",
    severity: "INFO",
    sammanstallningen: {
      flyttade: 0,
      manuell: [],
      dubbletter: [],
      vantar: 0,
      kvar: 0,
      utfall: "upptagen",
    },
  },
  {
    fall: "en avbruten körning med felet",
    severity: "ERROR",
    sammanstallningen: {
      flyttade: 1,
      manuell: [],
      dubbletter: [],
      vantar: 0,
      kvar: 1,
      utfall: "avbruten",
      fel: "Drive svarade inte",
    },
  },
])(
  "sammanställningen för $fall har nivån $severity och fälten i kontraktet",
  ({ severity, sammanstallningen }) => {
    const { logg, skrivet } = enRevisionslogg();

    logg.sammanstallning(sammanstallningen);

    expect(posterna(skrivet.join(""))).toEqual([
      sammanstallningspost(KORNINGEN, { severity, ...sammanstallningen }),
    ]);
  },
);

test("varje post skrivs för sig som en rad med radslut", () => {
  const { logg, skrivet } = enRevisionslogg();

  logg.rad({ ...FLYTTEN, namnFore: "natt\n.mp3" });
  logg.sammanstallning({
    flyttade: 1,
    manuell: [],
    dubbletter: [],
    vantar: 0,
    kvar: 0,
    utfall: "klar",
  });

  expect(skrivet).toEqual([
    expect.stringMatching(/^\{[^\n]*\}\n$/),
    expect.stringMatching(/^\{[^\n]*\}\n$/),
  ]);
});
