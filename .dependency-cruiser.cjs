// Arkitekturkontrollen: lagren, de publicerade modulerna och cyklerna (R8 punkt 8,
// constitution IV). `make arkitektur` kör reglerna på `src/`, och `make check` kör målet.
//
// Strukturen: `src/<kontext>/{doman,tillampning,adaptrar}/`, kontextens publicerade modul
// `src/<kontext>/index.ts`, kompositionsroten `src/ingangar/` och det delade i `src/gemensamt/`.
// Adaptrarna når bara den egna kontextens doman, tillampning och adaptrar och
// `src/gemensamt/index.ts`, inte andra kontexter.
// `doman` och `src/gemensamt/` importerar inga moduler utanför `src/`: inga av Nodes inbyggda
// moduler, med eller utan `node:`, och inga npm-paket. `src/gemensamt/` omfattas eftersom
// `doman` får importera `src/gemensamt/index.ts`.
// Kompositionsroten har inga lager: lagerreglerna gäller inte i `src/ingangar/`, inte heller
// för en katalog där som heter `doman`, `tillampning` eller `adaptrar`.
// Typimporter (`import type`) räknas inte, varken i lagren eller i cyklerna.
//
// Filen är kontraktet som kontrollen tillämpar. Ett brott rättas genom att flytta koden eller
// vända beroendet med en port, inte genom att ändra reglerna.

/** Beroendena som bara finns för typkontrollen och försvinner när koden körs. */
const TYPIMPORTER = ["type-only", "type-import"];

module.exports = {
  forbidden: [
    {
      name: "doman-beror-bara-pa-egen-doman-och-gemensamt",
      comment:
        "Domänen importerar bara kontextens egen doman och src/gemensamt/index.ts, inte yttre lager eller andra kontexter.",
      severity: "error",
      from: { path: "^src/([^/]+)/doman/", pathNot: "^src/ingangar/" },
      to: {
        path: "^src/",
        pathNot: ["^src/$1/doman/", "^src/gemensamt/index\\.ts$"],
        dependencyTypesNot: TYPIMPORTER,
      },
    },
    {
      name: "doman-och-gemensamt-importerar-inget-utanfor-src",
      comment:
        "Domänen och src/gemensamt/ importerar inga av Nodes inbyggda moduler och inga npm-paket. Det som behövs utifrån nås via en port i tillampning.",
      severity: "error",
      from: { path: ["^src/[^/]+/doman/", "^src/gemensamt/"], pathNot: "^src/ingangar/" },
      to: { pathNot: "^src/", dependencyTypesNot: TYPIMPORTER },
    },
    {
      name: "tillampning-beror-inte-pa-adaptrar",
      comment: "Tillämpningen importerar inte kontextens adaptrar. Vänd beroendet med en port.",
      severity: "error",
      from: { path: "^src/([^/]+)/tillampning/", pathNot: "^src/ingangar/" },
      to: { path: "^src/$1/adaptrar/", dependencyTypesNot: TYPIMPORTER },
    },
    {
      name: "adaptrar-beror-bara-pa-egen-kontext-och-gemensamt",
      comment:
        "Adaptrarna importerar bara kontextens egna doman, tillampning och adaptrar och src/gemensamt/index.ts, inte andra kontexter.",
      severity: "error",
      from: { path: "^src/([^/]+)/adaptrar/", pathNot: "^src/ingangar/" },
      to: {
        path: "^src/",
        pathNot: ["^src/$1/(doman|tillampning|adaptrar)/", "^src/gemensamt/index\\.ts$"],
        dependencyTypesNot: TYPIMPORTER,
      },
    },
    {
      name: "bara-publicerade-moduler",
      comment:
        "En kontext når en annan bara genom src/<kontext>/index.ts. Kompositionsroten får nå allt.",
      severity: "error",
      from: { path: "^src/([^/]+)/", pathNot: "^src/ingangar/" },
      to: {
        path: "^src/[^/]+/",
        pathNot: ["^src/$1/", "^src/[^/]+/index\\.ts$"],
        dependencyTypesNot: TYPIMPORTER,
      },
    },
    {
      name: "ingen-beror-pa-kompositionsroten",
      comment: "Bara kompositionsroten kopplar ihop kontexterna. Ingen kontext importerar den.",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/ingangar/" },
      to: { path: "^src/ingangar/", dependencyTypesNot: TYPIMPORTER },
    },
    {
      name: "inga-cykler",
      comment: "Inga cykler, utom genom typimporter.",
      severity: "error",
      from: {},
      to: {
        circular: true,
        dependencyTypesNot: TYPIMPORTER,
        viaOnly: { dependencyTypesNot: TYPIMPORTER },
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".js"],
    },
  },
};
