# Kontrakt: revisionsloggen och sammanställningen

Jobbet skriver en JSON-rad per post på standard ut. Cloud Logging lägger raden i
`jsonPayload`. Poster med `logg: "revision"` går också till revisionsbucketen i 396 dagar
(R19). Fält som inte står här skrivs inte. Exemplen är påhittade.

## Gemensamma fält

| Fält | Typ | Innehåll |
|------|-----|----------|
| `logg` | `"revision"` eller `"sammanstallning"` eller `"drift"` | Vilken sorts post |
| `severity` | `"INFO"`, `"WARNING"`, `"ERROR"` | Nivån som Cloud Logging läser |
| `tid` | RFC 3339 | När posten skrevs |
| `korning` | sträng | Cloud Runs körning (`CLOUD_RUN_EXECUTION`), `lokal` utanför Cloud Run |
| `prov` | boolean | `true` i en provkörning (FR-022) |

## Revisionsrad (`logg: "revision"`)

| Fält | Typ | Innehåll | Krav |
|------|-----|----------|------|
| `handelse` | `"flytt"`, `"manuell"`, `"dubblett"`, `"uppackad"`, `"tagg"` | Vad som hände | FR-009–FR-011 |
| `status` | `"paborjad"`, `"klar"` | Före och efter ändringen i Drive (R16 punkt 5). En provkörning skriver bara `paborjad` med `prov: true` | SC-003 |
| `filId` | sträng | Drives id | FR-009 |
| `namnFore`, `namnEfter` | sträng | Filnamnet före och efter (med löpnummer, FR-004a) | FR-009 |
| `mappFore`, `mappEfter` | sträng | Sökvägen från enhetens rot, till exempel `Osorterat` och `Sorterat/House/Electro`. En genremapp i `mappFore`, som `Osorterat/Radio/Rock`, visar att mappen avgjorde genren (FR-013a) | FR-009 |
| `taggar` | `{ genre, artist, titel }` | Taggarna som de stod i filen. De avgjorde platsen, utom genren för en fil i en genremapp (FR-013a). Flera artistvärden skrivs med `, ` emellan. En tagg som saknas är `null`. Utelämnas när taggarna inte lästes eller inte gick att tolka | FR-009 |
| `skal` | `{ typ, text }` | För `manuell` och `dubblett`. Typerna nedan | FR-010 |
| `nyGenre` | sträng | För `flytt`, när låten skapar genren: genrens namn, till exempel `House/Orkester`. Annars utelämnad | FR-016a, R26 punkt 8 |
| `dubblettAv` | `{ filId, sokvag }` | För `dubblett`: filen i Sorterat med samma innehåll. `sokvag` är sökvägen från enhetens rot med filnamnet, till exempel `Sorterat/House/Ture Turbot - Natt i Linköping.mp3` | FR-010 |
| `urZip` | `{ filId, namn }` | För `uppackad` | R18 |
| `tagg` | `{ falt, fore, efter, kalla }` | För `tagg` (US3) | FR-011 |

Skälens typer och texter (texterna i specen är ordagranna):

| Typ | Text |
|-----|------|
| `inte-ljud` | `inte ett ljudformat` |
| `saknas` | `genre saknades`, `artist saknades`, `titel saknades` (första som saknas). `titel saknades` används också när ingen titel ryms i sökvägen (FR-008b) |
| `okand-genre` | `okänd genre: <genretaggen>` |
| `krock` | `krock med <sökväg i Sorterat>` |
| `otolkbar` | `går inte att tolka` |
| `zip-uppackad` | `uppackad` |
| `zip-trasig` | `zip går inte att packa upp` |
| `zip-i-zip` | `zip i zip` |
| `zip-for-stor` | `zip för stor` |
| `dubblett` | `dubblett av <sökväg i Sorterat>`, utan `Sorterat/` som i `krock` |

Exempel (US1 scenario 1 och 2):

```json
{"logg":"revision","severity":"INFO","tid":"2027-01-10T08:00:03Z","korning":"sortering-abc12","prov":false,"handelse":"flytt","status":"klar","filId":"1AbC","namnFore":"natt.mp3","namnEfter":"Ture Turbot - Natt i Linköping.mp3","mappFore":"Osorterat","mappEfter":"Sorterat/House","taggar":{"genre":"House","artist":"Ture Turbot","titel":"Natt i Linköping"}}
```

## Sammanställning (`logg: "sammanstallning"`)

En post i slutet av varje körning (FR-023, FR-023a), också när genomgången misslyckas. Den saknas
bara när jobbet stannar innan körningen har börjat: ett okänt argument eller ett ogiltigt antal i `--hogst`, en
underkänd konfiguration, en miljövariabel som saknas eller att sorteringen är avstängd i miljön, eller
begränsad och `--hogst` saknas (R15 punkt 10 och 11). Den saknas också när Cloud Run avbryter jobbet vid tidsgränsen,
till exempel när Drive slutar svara sent i körningen och omförsöken inte hinner bli klara. Larmet
går då ändå. `severity` är `ERROR` när `utfall` är `avbruten`, annars `INFO`.

| Fält | Typ | Innehåll |
|------|-----|----------|
| `flyttade` | tal | Antal flyttade till Sorterat. I en provkörning antalet som skulle ha flyttats |
| `manuell` | `[{ filId, namn, skal }]` | Filerna till `Manuell hantering` med skäl, i ordningen de avgjordes, och en tom lista när det inte finns några. `namn` är namnet i Osorterat och `skal` har samma form som i revisionsraden. I en provkörning filerna som skulle ha gått dit |
| `dubbletter` | `[{ filId, namn, dubblettAv }]` | Filerna till `Dubbletter`, i ordningen de avgjordes, och en tom lista när det inte finns några. `namn` är namnet i Osorterat och `dubblettAv` har samma form som i revisionsraden. I en provkörning filerna som skulle ha gått dit |
| `vantar` | tal | Filer som lämnades till en senare körning (FR-002a), filer som ändrades, flyttades inom enheten eller lades i papperskorgen under körningen (R16 punkt 2), och zip-filer tills fas 4 är byggd |
| `kvar` | tal | Filer som inte hanns med inom tidsbudgeten (R15 punkt 3), eller som var kvar när antalet i `--hogst` var nått (R15 punkt 11) |
| `andradeTaggar` | tal | Ändrade taggar (US3) |
| `sorterat` | `{ block: { nummer, antal }, felplacerade: [{ filId, sokvag, borde }], saknarTaggar: [{ filId, sokvag, saknas }], okandGenre: [{ filId, sokvag, genre }] }` | Filer i Sorterat i blocket som kontrollerades (R21 punkt 1). Utelämnas när tidsbudgeten inte räckte |
| `forslag` | `[{ genre, antal, kalla }]` | Okända genrer med antal filer, störst först. `kalla` är `taggar` eller den externa källan (US3) |
| `utfall` | `"klar"`, `"avbruten"`, `"upptagen"` | `upptagen` när en annan körning pågick (R15 punkt 4) |
| `fel` | sträng eller utelämnat | Felet som avbröt körningen, utan filnamn |

## Driftposter (`logg: "drift"`)

Start, slut, omförsök mot Drive och fel. De innehåller aldrig taggar och sparas 30 dagar.
Utöver de gemensamma fälten har de (ägarens beslut 2026-12-28):

| Fält | Typ | Innehåll |
|------|-----|----------|
| `handelse` | `"start"`, `"slut"`, `"omforsok"`, `"fel"` | Körningens första och sista driftpost, ett omförsök (R16 punkt 6) och felet som avslutar körningen |
| `slutkod` | tal | Bara för `slut`: slutkoden i [jobbet.md](./jobbet.md), avsnittet *Slutkoder* |
| `anrop` | sträng | För `omforsok`, och för `fel` när ett anrop orsakade det: metodens namn, till exempel `files.update`. Aldrig adressen, som har id |
| `status` | tal eller utelämnat | För `omforsok` och `fel`: HTTP-statusen, när det finns ett svar |
| `forsok` | tal | Bara för `omforsok`: vilket omförsök i ordningen, från 1 |
| `fel` | sträng | Bara för `fel`: samma text som `fel` i sammanställningen, utan filnamn |

`omforsok` har `severity` `WARNING` och `fel` har `ERROR`. Övriga har `INFO`.

Exempel på en körning utanför Cloud Run:

```json
{"logg":"drift","severity":"INFO","tid":"2027-01-10T08:00:00Z","korning":"lokal","prov":false,"handelse":"start"}
{"logg":"drift","severity":"INFO","tid":"2027-01-10T08:00:01Z","korning":"lokal","prov":false,"handelse":"slut","slutkod":0}
```
