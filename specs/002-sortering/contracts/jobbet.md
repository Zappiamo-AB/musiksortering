# Kontrakt: jobbet och mapparna i Drive

## Kommandot

```text
node src/ingangar/jobb.ts [--prov] [--hogst=<antal>]
```

| Argument | Verkan |
|----------|--------|
| (inget) | En vanlig körning: kontrollen av pågående körningar, genomgången, besluten, ändringarna i Drive, revisionsraderna och sammanställningen. Kräver att `SORTERING` är `pa` (R15 punkt 10) |
| `--prov` | En provkörning (FR-022): genomgången och besluten utan något anrop som ändrar Drive. Revisionsrader med `prov: true` och en sammanställning |
| `--hogst=<antal>` | En begränsad körning (FR-022a, R15 punkt 11): slutar när så många filer har lagts i Sorterat. Ett heltal från 1 till 100, skrivet med bara siffror. Kräver att `SORTERING` är `begransad` eller `pa`. Går att kombinera med `--prov`, som inte kräver något av `SORTERING` |

Ägaren startar en körning i en miljö med:

```fish
gcloud run jobs execute sortering --region=europe-north2 --project=$GCP_PROJEKT --args=--prov
```

En begränsad körning, först som provkörning:

```fish
gcloud run jobs execute sortering --region=europe-north2 --project=$GCP_PROJEKT --args=--prov,--hogst=20 --wait
gcloud run jobs execute sortering --region=europe-north2 --project=$GCP_PROJEKT --args=--hogst=20 --wait
```

## Slutkoder

| Kod | När |
|-----|-----|
| 0 | Körningen är klar, också när tidsbudgeten tog slut, när antalet i `--hogst` var nått, när en annan körning pågick eller när filer gick till `Manuell hantering` |
| 1 | Fel: Drive svarade inte efter omförsöken, konfigurationen underkändes, en miljövariabel saknades eller var tom, en mapp saknades, en kontroll efter en flytt stämde inte, pågående körningar gick inte att fråga efter, sorteringen är avstängd eller begränsad i miljön (R15 punkt 10), eller ett okänt argument eller ett ogiltigt antal i `--hogst`, så att ett felskrivet argument aldrig blir en vanlig körning. Ett sådant argument stoppar jobbet före den första posten. Ger larmet (FR-024) |

## Mapparna i den delade enheten

```text
<delad enhet>/
├── Osorterat/            DJ:arna lägger filer här, också i undermappar. En mapp med en genres namn avgör genren (FR-013a)
├── Sorterat/
│   └── <genre>/<artist> - <titel>.<ändelse>
├── Manuell hantering/    ägaren hanterar för hand
├── Dubbletter/           ägaren tömmer
└── README                texten i docs/information-till-djs.md
```

Tjänsten skapar mappar under Sorterat och `Manuell hantering` och `Dubbletter` om de saknas.
Genremappen för en ny genre märks med `appProperties` `genre=skapad`, också när någon har skapat den för
hand (FR-016a, R26 punkt 5).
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
