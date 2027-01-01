// De påhittade ljudfilerna i tests/hjalp/ljudfiler.ts (T069) går att läsa och bär fält som
// sorteringen inte använder. Annars bevisar testerna av taggadaptern ingenting.
import { parseBuffer } from "music-metadata";
import { expect, test } from "vitest";

import { ljudfil, LJUDFORMATEN, type Ljudformat } from "../../hjalp/ljudfiler.ts";
import { OVRIGA_FALT } from "../../hjalp/taggformat.ts";

/** Behållaren som music-metadata läser ut för varje format. */
const BEHALLARNA: Readonly<Record<Ljudformat, string>> = {
  mp3: "MPEG",
  flac: "FLAC",
  m4a: "M4A/isom",
  aac: "ADTS/MPEG-4",
  aiff: "AIFF",
  wav: "WAVE",
  ogg: "Ogg",
};

const TAGGARNA = { genre: "House", artist: "Ture Turbot", titel: "Natt i Linköping" };

test.each([
  ...LJUDFORMATEN.map((format) => ({ format, id3version: 3 as const })),
  { format: "mp3" as const, id3version: 2 as const },
])(
  "den påhittade filen i $format har taggarna och fler fält (id3version $id3version)",
  async (fallet) => {
    const { format, id3version } = fallet;
    const filen = ljudfil(format, { id3version, egen: TAGGARNA });

    const { common, format: formatet } = await parseBuffer(filen);

    expect(formatet.container).toBe(BEHALLARNA[format]);
    expect(common).toMatchObject({
      genres: [TAGGARNA.genre],
      artist: TAGGARNA.artist,
      title: TAGGARNA.titel,
      comments: [expect.objectContaining({ text: OVRIGA_FALT.kommentar })],
      picture: [expect.objectContaining({ format: "image/png" })],
      encodedBy: OVRIGA_FALT.kodadAv,
    });
  },
);

/** Signaturens fält i varje taggformat (R26 punkt 2). */
const SIGNATURENS_FALT: Readonly<Record<Ljudformat, readonly [taggen: string, falt: string]>> = {
  mp3: ["ID3v2.3", "TXXX:MUSIKSORTERING_GENRE"],
  flac: ["vorbis", "MUSIKSORTERING_GENRE"],
  m4a: ["iTunes", "----:se.zappiamo:MUSIKSORTERING_GENRE"],
  aac: ["ID3v2.3", "TXXX:MUSIKSORTERING_GENRE"],
  aiff: ["ID3v2.3", "TXXX:MUSIKSORTERING_GENRE"],
  wav: ["ID3v2.3", "TXXX:MUSIKSORTERING_GENRE"],
  ogg: ["vorbis", "MUSIKSORTERING_GENRE"],
};

test.each(LJUDFORMATEN)(
  "en signerad påhittad fil i %s har signaturen i sitt fält",
  async (format) => {
    const [taggen, id] = SIGNATURENS_FALT[format];
    const filen = ljudfil(format, { egen: { ...TAGGARNA, signatur: "v1:pahittad" } });

    const { native } = await parseBuffer(filen);

    expect(native[taggen]).toContainEqual({ id, value: "v1:pahittad" });
    expect(native[taggen]).toHaveLength(7);
  },
);

test("en fil kan ha ID3v1 och ID3v2 som säger olika", async () => {
  const filen = ljudfil("mp3", { egen: TAGGARNA, id3v1: { ...TAGGARNA, genre: "Pop" } });

  const { native } = await parseBuffer(filen);

  expect(native["ID3v2.3"]).toContainEqual({ id: "TCON", value: "House" });
  expect(native["ID3v1"]).toContainEqual({ id: "genre", value: "Pop" });
});

test.each([
  { format: "flac", id3version: 3 },
  { format: "ogg", id3version: 3 },
  { format: "m4a", id3version: 3 },
  { format: "mp3", id3version: 4 },
] as const)("den påhittade filen i $format kan ha flera artistvärden", async (fallet) => {
  const artist = ["Ture Turbot", "Stig Spigg"];
  const filen = ljudfil(fallet.format, { ...fallet, egen: { ...TAGGARNA, artist } });

  const { common } = await parseBuffer(filen);

  expect(common).toMatchObject({ artists: artist, title: TAGGARNA.titel });
});
