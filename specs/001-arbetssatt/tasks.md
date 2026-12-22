# Tasks: Arbetssättet för specdriven agentisk utveckling

**Input**: [research.md](./research.md) och uppstartschecklistan (`docs/uppstartschecklista.md`).
Arbetssättet har ingen `spec.md` eller `plan.md`, så uppgifterna pekar på besluten.

Uppgifts-id tas med `python3 scripts/uppgifter.py nasta`. CI bockar av efter merge.

## Format: `[ID] [P?] Beskrivning`

- **[P]**: kan göras parallellt (olika filer, inga beroenden)

---

## Phase 1: Uppstart, verktygskedjan för TypeScript (#9)

**Mål**: `make install`, `make check`, `make test` och `make e2e` fungerar i en ny worktree med
låsta beroenden och en total tidsgräns på varje testkommando (R9, constitution II, III och VII).

**Klart när**: `make check` är grön på grenen och i CI, och proven i T001 visar att den blir
röd vid varje sorts fel.

- [ ] T001 Prov i `tests/unit/` som visar att `make check` blir röd vid ett fallerande
      Vitest-test, ett lintfel, ett formatfel och ett typfel, att `scripts/tidsgrans.py`
      avbryter ett kommando (med barnprocesser) som överskrider gränsen och svarar med en
      slutkod skild från 0, och att ett kommando inom gränsen får behålla sin slutkod (R9 punkt 5)
- [ ] T002 [P] `package.json`, `package-lock.json`, `.nvmrc`, `tsconfig.json`,
      `eslint.config.js`, Prettiers inställning, `vitest.config.ts` och `node_modules/` i
      `.gitignore`, med versionerna och tidsgränserna per test i R9 punkt 1–5
- [ ] T003 [P] `scripts/tidsgrans.py`: kör ett kommando med en total tidsgräns, bara
      standardbiblioteket (R9 punkt 5)
- [ ] T004 `Makefile` med `install`, `lint`, `typkontroll`, `test`, `e2e` och `check`,
      hookarnas Python-prov lokalt, de totala tidsgränserna och grindarnas mål utanför `check`
      (R9 punkt 5–7, `docs/grindar.md` avsnittet *Makefile och CI*)
- [ ] T005 `.github/workflows/ci.yml`: Node från `.nvmrc` med `actions/setup-node` fäst med
      SHA och `npm ci` i *Projektets kontroller* och *verktyg*, Python-proven hoppas över i
      *Projektets kontroller* (R9 punkt 6), och
      ekosystemet `npm` i `.github/dependabot.yml` (R9 punkt 2)
