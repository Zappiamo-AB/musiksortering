// Huvudartisten ur det första artistvärdet (R17 punkt 5 i specs/002-sortering, FR-014).

export interface Huvudartist {
  readonly namn: string;
}

/** Från den första ` feat. ` eller ` ft. ` till slutet, också när den inleds med en parentes. */
const MEDVERKANDE = / \(?(?:feat|ft)\. .*$/isu;

export const huvudartisten = (artist: string): Huvudartist => ({
  namn: artist.replace(MEDVERKANDE, "").trim(),
});
