---
name: "acceptanstester"
description: "Mönstren för tester i projektet: var ett test hör hemma, hur det heter, hur bevis lämnas och hur ett rött test visas. Förladdas hos testskrivaren."
user-invocable: false
---

# Testernas mönster

Kraven står i konstitutionen, princip II (`.specify/memory/constitution.md`), och i
`CLAUDE.md`. Den här skillen säger var testerna ligger och hur de ser ut i det här repot.

## Var testet hör hemma

Testerna är Vitest-filer, `*.test.ts`, i `tests/` (R22 punkt 5 i `specs/002-sortering/research/`).

Testfilerna är de som matchar mönstren i `.claude/omraden.json`, och bara där får
testskrivaren skriva. Ett test som ligger någon annanstans går inte att skriva.

| Nivå | Vad som prövas där | Var | Körs med |
|------|--------------------|-----|----------|
| Enhet | Domän och tillämpning i en kontext, utan nät och filer | `tests/unit/<kontext>/<lager>/` | `make test` |
| Integration | Adaptrar, med falska externa tjänster | `tests/integration/<kontext>/` | `make test` |
| Arkitektur | Reglerna för lager och kontexter | `.dependency-cruiser.cjs`, med prov i `tests/unit/test_arkitekturkontroll.py` | `make arkitektur` och `make pythonprov` |
| Acceptans | Acceptansscenarier genom ingången, med en Drive i minnet och påhittade ljudfiler | `tests/e2e/` | `make e2e` |
| Rök | Det driftsatta, i testmiljön | `tests/rok/` | CI efter driftsättning, inte lokalt |

Hookarnas tester i `tests/unit/test_*.py` hör till arbetssättet och körs med Python, oavsett
projektets språk.

Läs en grannfil innan du skriver, och använd dess hjälpfunktioner och fixturer i stället för
att skriva egna.

## Namn och märkning

- Ett test per acceptansscenario, med scenariots id först i namnet, skrivet som språket
  skriver testnamn: `"us1_s3: <vad som prövas>"`. Resten av namnet säger vad som prövas, på
  svenska, med begreppen i `docs/doman/ordlista.md`.
- Testet märks med specen och scenariots id, så att ett verktyg kan läsa ut vilket scenario
  det hör till: kommentaren `// scenario: 002 us1_s3` på raden direkt ovanför testet. Märkningen avgör
  vilket scenario testet hör till.
- Tester som inte hör till ett scenario (grenar i kärnlogiken, skript, hooks) får ett namn
  som är en mening om beteendet: `test_efterarbetaren_far_inte_skriva_filer`.
- Flera fall av samma regel skrivs som ett tabellstyrt test (en tabell med fall, i Python
  `pytest.mark.parametrize`), inte som upprepad kod.

## Bevis

Ett acceptanstest lämnar bevis i PR:ens granskningsunderlag som sista steg, efter den sista
kontrollen. Beviset är körningens sammanställning och revisionsrader som JSON, som CI
sparar som artefakt (R22 punkt 6).

## Kodhälsa i testfiler

Kodhälsogrinden gäller också testfiler: en ny testfil ska ha 10,0 och ingen funktion med
flera villkor eller loopar efter varandra (Bumpy Road Ahead). Håll hjälpfunktionerna små, med
ett block var, och ge varje steg en egen funktion med ett namn som säger vad den avgör.
Granska filerna du har skapat eller ändrat som skillen `kodhalsa` säger, innan du svarar.

## Värden

Värden, texter och gränsvärden tas ordagrant ur `spec.md` och ur de konfigurations- och
språkfiler som `CLAUDE.md` pekar ut. Räkna inte fram ett förväntat värde med samma formel som
koden har. Skriv värdet som specen anger.

## Rött av rätt skäl

Kör varje nytt test innan du svarar (`npx --no-install vitest run <fil> -t "<namn>"`,
och för hookarnas och skriptens prov `pytest <fil>::<test>`). Testet
ska fallera för att beteendet saknas: en kontroll som inte håller, eller en import av något som
inte finns än. Det är inte klart om det

- fallerar på ett fel i testet (stavfel, fel fixtur, fel sökväg),
- redan är grönt. Då finns beteendet, och det skrivs under *Öppna frågor*.

Kärnlogiken (`src/*/doman/`) ska ha den grentäckning som konstitutionen kräver, och
`make tackningsgrind` faller annars. Skriv enhetstester för de grenar som scenarierna inte når. Grenar
som implementeraren lägger till senare kommer tillbaka till dig med `fil:rad`.
