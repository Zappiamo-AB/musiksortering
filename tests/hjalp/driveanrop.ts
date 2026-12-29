// Hittar anropen till Drives API i koden, med typerna ur TypeScript. Typerna gör att ett anrop
// hittas också när metoden nås genom en variabel, ett alias eller hakparenteser.
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const REPOT = fileURLToPath(new URL("../../", import.meta.url));

/** Klassen för en resurs i klienten, till exempel `Resource$Files`. */
const RESURSEN = /^Resource\$(\w+)$/;

/** En fil som bara finns i minnet, bredvid adaptrarna, så att importerna fungerar som där. */
const PAHITTAD = join(REPOT, "src/sortering/adaptrar/pahittad.ts");

const alla = (noden: ts.Node): ts.Node[] => [noden, ...noden.getChildren().flatMap(alla)];

/** Metoden som `files.update`, eller inget när deklarationen inte hör till Drives API. */
const metoden = (deklarationen: ts.Node | undefined): string[] => {
  if (deklarationen === undefined || !ts.isMethodDeclaration(deklarationen)) {
    return [];
  }
  const klassen = deklarationen.parent;
  const namnet = ts.isClassDeclaration(klassen) ? (klassen.name?.text ?? "") : "";
  const resursen = RESURSEN.exec(namnet)?.[1];
  return resursen === undefined
    ? []
    : [`${resursen.toLowerCase()}.${deklarationen.name.getText()}`];
};

const deklarationerna = (
  typerna: ts.TypeChecker,
  noden: ts.Node,
): readonly (ts.Node | undefined)[] =>
  ts.isCallExpression(noden)
    ? [typerna.getResolvedSignature(noden)?.declaration]
    : (typerna.getSymbolAtLocation(noden)?.declarations ?? []);

/** Det i en eller flera filer som når Google: metoderna i Drives API och adresserna. */
export interface Googleanropen {
  readonly metoder: readonly string[];
  readonly adresser: readonly string[];
}

const unika = (texterna: readonly string[]): string[] => [...new Set(texterna)].sort();

export class Kodlasaren {
  readonly #program: ts.Program;
  readonly #filerna: readonly string[];

  /** Läser `src/` och en påhittad fil med koden, som inte skrivs till disken. */
  constructor(pahittadKod: string) {
    const tsconfig = ts.readConfigFile(join(REPOT, "tsconfig.json"), (fil) => ts.sys.readFile(fil));
    const { options, fileNames } = ts.parseJsonConfigFileContent(tsconfig.config, ts.sys, REPOT);
    const varden = ts.createCompilerHost(options, true);
    const lasFilen = varden.getSourceFile.bind(varden);
    varden.getSourceFile = (fil, sprak) =>
      fil === PAHITTAD ? ts.createSourceFile(fil, pahittadKod, sprak, true) : lasFilen(fil, sprak);
    this.#filerna = fileNames.filter((fil) => fil.startsWith(join(REPOT, "src/")));
    this.#program = ts.createProgram([...this.#filerna, PAHITTAD], options, varden);
  }

  iSrc(): Googleanropen {
    return this.#anropen(this.#filerna);
  }

  iDenPahittade(): Googleanropen {
    return this.#anropen([PAHITTAD]);
  }

  #anropen(filerna: readonly string[]): Googleanropen {
    const typerna = this.#program.getTypeChecker();
    const noderna = filerna
      .map((fil) => this.#program.getSourceFile(fil))
      .filter((filen) => filen !== undefined)
      .flatMap(alla);
    return {
      metoder: unika(noderna.flatMap((nod) => deklarationerna(typerna, nod)).flatMap(metoden)),
      adresser: unika(
        noderna
          .filter((nod) => ts.isStringLiteralLike(nod) || ts.isTemplateHead(nod))
          .map(({ text }) => text)
          .filter((text) => text.includes("googleapis.com")),
      ),
    };
  }
}
