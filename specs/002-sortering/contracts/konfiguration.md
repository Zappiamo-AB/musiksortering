# Kontrakt: konfigurationen

Filerna ligger i `config/sortering/` och är den enda auktoritativa källan (FR-003e, FR-016,
R20). `make check` och jobbets start kontrollerar dem. Ett okänt fält underkänns.

## `genrer.json`

```json
{
  "genrer": ["House", "Lounge", "Pop", "EDM", "Disco"],
  "regler": [
    { "tagg": "Nu Disco", "genre": "Disco" }
  ]
}
```

| Fält | Regel |
|------|-------|
| `genrer` | Minst en. Ingen genre två gånger efter normaliseringen i R17 punkt 6. Namnet är mappens namn och följer FR-008 utan ändring. Ett `/` delar namnet i en mapp och en undermapp, som `Övriga genrer/Punk`. Högst ett `/`, och varje del följer FR-008 för sig. Den yttre mappen får inte själv vara en genre i listan (jämfört efter normaliseringen), eftersom artister och genrer då skulle ligga blandade. Genrer i samma yttre mapp skriver den likadant: `Övriga genrer/Punk` och `övriga genrer/R&B` underkänns |
| `regler[].tagg` | En genretagg. En genre i en undermapp matchar bara sitt hela namn, så taggen `Punk` behöver en regel för `Övriga genrer/Punk`. Matchas efter normaliseringen. Ingen tagg två gånger. Får inte vara en genre i listan |
| `regler[].genre` | Måste finnas i `genrer`, skriven som där (FR-013) |

Genrerna och reglerna är ägarens beslut 2026-12-30, efter provkörningen i prod. De kompletteras när
en provkörning visar fler okända genrer. Delningen på `;` och artistreglerna kommer med US2.

## `artister.json` (US2)

```json
{
  "regler": [
    { "artist": "ture turbot", "mapp": "Ture Turbot" }
  ]
}
```

En regel säger vilken mapp en huvudartist hamnar i, matchad efter samma normalisering som
genrerna. Utan regel blir mappen huvudartisten som den står i taggen.

## `installningar.json`

```json
{
  "mappar": {
    "osorterat": "Osorterat",
    "sorterat": "Sorterat",
    "manuell": "Manuell hantering",
    "dubbletter": "Dubbletter"
  },
  "schema": {
    "intervallMinuter": 10,
    "pausFran": "03:00",
    "pausTill": "07:00",
    "tidszon": "Europe/Stockholm"
  },
  "vantetidMinuter": 5,
  "tidsbudgetMinuter": 8,
  "kontrolleraISorteratPerKorning": 200,
  "ljudandelser": ["mp3", "flac", "m4a", "aac", "aif", "aiff", "wav", "ogg"],
  "zip": { "packatMaxGiB": 2, "uppackatMaxGiB": 4, "posterMax": 500 }
}
```

Värdena kommer från specen (FR-002, FR-002a, Assumptions) och från R15, R18 och R21.
`schema` läses av OpenTofu, som bygger cron-uttrycket `*/10 0-2,7-23 * * *` för Cloud
Scheduler, och av domänens funktion för nästa körning, som testet för US1 scenario 12 prövar.
Schemat står alltså på ett ställe (R15 punkt 1). Kontrollen kräver att intervallet delar 60
och att pausen börjar och slutar på hela timmar. Ändelserna för
ljudformaten är specens lista (MP3, FLAC, M4A/AAC, AIFF, WAV, Ogg).

## Miljövariabler på jobbet

Sätts av OpenTofu. I CI kommer värdena från miljöhemligheter och lokalt från filer som git
ignorerar, aldrig från repot (R15 punkt 6 i 001-arbetssatt, R20 punkt 4, R24 punkt 4).

| Variabel | Innehåll |
|----------|----------|
| `DELAD_ENHET` | Den delade enhetens id |
| `SORTERING` | `pa` tillåter en körning utan `--prov`. `begransad` tillåter den bara med `--hogst` (R15 punkt 11). Alla andra värden, ett tomt värde och en variabel som saknas stoppar den (R15 punkt 10). Ingen hemlighet, och står i koden |
| `GCP_PROJEKT`, `GCP_REGION` | För kontrollen av pågående körningar (R15 punkt 4). Regionen är `europe-north2`, ingen hemlighet, och står i koden |
| `CLOUD_RUN_JOB`, `CLOUD_RUN_EXECUTION` | Sätts av Cloud Run |
