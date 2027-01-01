# Kontextkarta

Kontexterna i `src/`, deras ansvar och hur de talar med varandra (constitution IV, R22).
Begreppen står i [ordlistan](./ordlista.md).

## Kontexterna

| Kontext | Katalog | Ansvar | Spec |
|---------|---------|--------|------|
| Sortering | `src/sortering/` | Genomgången av den delade enheten, besluten för varje fil, flytten, revisionsloggen och sammanställningen | 002, US1, US2, US4 |
| Taggning | `src/taggning/` | Uppslag i den externa källan och skrivning av saknade taggar. Byggs med US3 efter R14 | 002, US3 |

Kompositionsroten `src/ingangar/` kopplar ihop kontexterna och adaptrarna. `jobb.ts` är
ingången för Cloud Run-jobbet. `src/sortering/index.ts` är den publicerade modulen för Sortering:
`sortera` (körningen som flyttar filer), `provkor` (provkörningen) och portarna som ingången
kopplar till adaptrarna. `src/gemensamt/` är tomt tills två kontexter behöver samma sak.

## Relationer

```text
ingangar/jobb.ts ──► sortering ──(publicerad modul)──► taggning   (från US3)
```

Sortering är kund till Taggning: den frågar efter taggar som saknas för en fil och får
tillbaka taggarna och revisionsraderna för dem. Taggning känner inte till Sortering.

## Portar i Sortering

| Port | Adapter | Extern tjänst |
|------|---------|---------------|
| `Drive` (läsa, läsa ett byteintervall, läsa en fils uppgifter, skapa mapp, märka en mapp som en skapad genre, flytta, och ladda upp från fas 4). Ingen metod raderar | `adaptrar/drive.ts`, med omförsöken i `adaptrar/driveanrop.ts` | Google Drive API v3 (`@googleapis/drive`) |
| `DriveLasbar` (bara läsa, för provkörningen) | samma adapter | samma |
| `Taggläsare` | `adaptrar/taggar.ts` | `music-metadata` med `@tokenizer/range` |
| `Zipläsare` | `adaptrar/zip.ts` | `yauzl` |
| `Revisionslogg` | `adaptrar/logg.ts` | standard ut till Cloud Logging |
| `Korningar` (pågående körningar) | `adaptrar/korningar.ts` | Cloud Run Admin API v2 |
| `Konfigurationslasare` | `adaptrar/konfiguration.ts` | filerna i `config/sortering/` |
| `Driftlogg` | `adaptrar/logg.ts` | standard ut till Cloud Logging |
| `Klocka` | `adaptrar/klocka.ts` | systemets tid |

## Regler som arkitekturkontrollen tillämpar

Reglerna står i `.dependency-cruiser.cjs` och gäller oförändrade: `doman` importerar bara
den egna domänen och `src/gemensamt/index.ts`, ingen kod i `doman` eller `gemensamt` importerar
något utanför `src/`, `tillampning` importerar inte `adaptrar`, en kontext når en annan bara
genom `src/<kontext>/index.ts`, ingen importerar `src/ingangar/`, och inga cykler.
