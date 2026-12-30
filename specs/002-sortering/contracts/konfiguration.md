# Kontrakt: konfigurationen

Filerna ligger i `config/sortering/` och är den enda auktoritativa källan (FR-003e, FR-016,
R20). `make check` och jobbets start kontrollerar dem. Ett okänt fält underkänns.

## `genrer.json`

```json
{
  "genrer": ["House/Electro", "Dance", "Dance/Techno", "Radio/Punk"],
  "regler": [
    { "tagg": "2 DANCE TECHNO", "genre": "Dance/Techno" }
  ]
}
```

| Fält | Regel |
|------|-------|
| `genrer` | Minst en. Ingen genre två gånger efter normaliseringen i R17 punkt 6. Namnet är mappens namn och följer FR-008 utan ändring. Ett `/` delar namnet i en mapp och en undermapp, som `Radio/Punk`. Högst ett `/`, och varje del följer FR-008 för sig. Den yttre mappen får själv vara en genre i listan, som `Dance` och `Dance/Techno`. Den yttre mappen skrivs likadant överallt, också när den själv är en genre: `Radio/Punk` och `radio/R&B` underkänns, och `dance` och `Dance/Techno` |
| `regler[].tagg` | En genretagg. En genre i en undermapp matchar bara sitt hela namn, så taggen `Punk` behöver en regel för `Radio/Punk`. Matchas efter normaliseringen. Ingen tagg två gånger. Får inte vara en genre i listan |
| `regler[].genre` | Måste finnas i `genrer`, skriven som där (FR-013) |

Genrerna och reglerna är ägarens beslut 2026-12-31 (`spec.md`, *Clarifications*). De kompletteras när
en provkörning visar fler okända genrer. Delningen på `;` kommer med US2.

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
