# Drift av Musiksortering

Engångssteg som inte kan göras i kod. Bocka av och skriv datum när ett steg är gjort.
Skriv aldrig hemligheter här.

## 1. Molnkonto

- [ ] Organisationens förvalda plats för loggar: `europe-north2`, före projekten (R1, #14)
- [ ] GCP-projekt för test och prod i `europe-north2` (R1, #14)

## 2. Domän och certifikat

Ingen domän behövs: jobbet har ingen publik adress (R1).

## 3. GitHub

- [x] Ruleset `main` (finns 2026-12-22)
- [x] Automatisk borttagning av grenar (finns 2026-12-22)
- [x] Projektboarden *musiksortering spec-kit*, nummer 2 hos Zappiamo-AB (2026-12-22)
- [ ] Boardens inbyggda arbetsflöden (#7)
- [ ] Repo-variabler för OIDC

## 4. Larm

- [ ] Budgetlarm
- [ ] Prenumeration på larm bekräftad

## Logg

| Datum | Steg | Vem | Anteckning |
|-------|------|-----|------------|
| 2026-12-22 | specify-cli v1.5.1 installerat | ägaren | `uv tool install --force specify-cli --from git+https://github.com/github/spec-kit.git@v1.5.1`. Varje maskin som kör Spec Kit behöver samma version |
| 2026-12-22 | Projektboarden skapad och länkad till repot | Claude Code | `gh project create` med fälten Spec (text), Framdrift (text), Prioritet (P1–P5), och Status med Spec Kits steg |
