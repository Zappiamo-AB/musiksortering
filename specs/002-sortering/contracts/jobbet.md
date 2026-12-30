# Kontrakt: jobbet och mapparna i Drive

## Kommandot

```text
node src/ingangar/jobb.ts [--prov]
```

| Argument | Verkan |
|----------|--------|
| (inget) | En vanlig körning: kontrollen av pågående körningar, genomgången, besluten, ändringarna i Drive, revisionsraderna och sammanställningen. Kräver att `SORTERING` är `pa` (R15 punkt 10) |
| `--prov` | En provkörning (FR-022): genomgången och besluten utan något anrop som ändrar Drive. Revisionsrader med `prov: true` och en sammanställning |

Ägaren startar en körning i en miljö med:

```fish
gcloud run jobs execute sortering --region=europe-north2 --project=$GCP_PROJEKT --args=--prov
```

## Slutkoder

| Kod | När |
|-----|-----|
| 0 | Körningen är klar, också när tidsbudgeten tog slut, när en annan körning pågick eller när filer gick till `Manuell hantering` |
| 1 | Fel: Drive svarade inte efter omförsöken, konfigurationen underkändes, en miljövariabel saknades eller var tom, en mapp saknades, en kontroll efter en flytt stämde inte, pågående körningar gick inte att fråga efter, sorteringen är avstängd i miljön (R15 punkt 10), eller ett okänt argument, så att ett felskrivet `--prov` aldrig blir en vanlig körning. Ett okänt argument stoppar jobbet före den första posten. Ger larmet (FR-024) |

## Mapparna i den delade enheten

```text
<delad enhet>/
├── Osorterat/            DJ:arna lägger filer här, också i undermappar
├── Sorterat/
│   └── <genre>/<artist>/<artist> - <titel>.<ändelse>
├── Manuell hantering/    ägaren hanterar för hand
├── Dubbletter/           ägaren tömmer
└── README                texten i docs/information-till-djs.md
```

Tjänsten skapar mappar under Sorterat och `Manuell hantering` och `Dubbletter` om de saknas.
Den raderar aldrig något, flyttar aldrig något ur Sorterat, `Manuell hantering` eller
`Dubbletter` och ändrar aldrig README (R16, R20 punkt 5).

## Behörigheter för jobbets tjänstekonto

| Var | Behörighet | Varför |
|-----|------------|--------|
| Den delade enheten | Medlem med rollen *Innehållshanterare*, den lägsta roll som får flytta. Den får lägga i papperskorgen men inte radera för gott, provat i #15 (R14 i 001-arbetssatt) | Sorteringen |
| Jobbet i Cloud Run | `roles/run.viewer`, given på bara jobbet, för `run.executions.list` | Kontrollen av pågående körningar (R15 punkt 4) |
| Projektet | Ingen roll för loggar | Cloud Run skickar standard ut till Cloud Logging |

Schemat i prod startar jobbet som ett eget konto, `sortering-schema`, med `roles/run.invoker` på
bara jobbet och ingen åtkomst till Drive (R15 punkt 7).
