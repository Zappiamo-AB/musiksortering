# Drift av Musiksortering

Engångssteg som inte kan göras i kod. Bocka av och skriv datum när ett steg är gjort.
Skriv aldrig hemligheter här.

## 1. Molnkonto

- [x] Organisationens förvalda plats för loggar: `europe-north2`, före projekten (2026-12-25, R1, R13, #14)
- [ ] GCP-projekt för test och prod i `europe-north2` (R1, #14)

## 2. Domän och certifikat

Ingen domän behövs: jobbet har ingen publik adress (R1).

## 3. GitHub

- [x] Ruleset `main` (finns 2026-12-22)
- [x] Automatisk borttagning av grenar (finns 2026-12-22)
- [x] Projektboarden *musiksortering spec-kit*, nummer 2 hos Zappiamo-AB (2026-12-22)
- [ ] Boardens inbyggda arbetsflöden (#7)
- [x] Miljön `bocka-av`, bara för `main`, med `BOCKA_AV_NYCKEL` och `PROJEKT_TOKEN`, och
      variabeln `PROJEKT_NUMMER` (2026-12-22, #6)
- [ ] Repo-variabler för OIDC
- [x] CodeScene i PR:erna: under *Project configuration → Pull Request Integration* är
      "Enable pull request integration for this project" och "Configuration as code"
      påslagna, och kontrollen `CodeScene Code Health Review (main)` krävs i rulesetet `main`
      (2026-12-25, R12)

## 4. Larm

- [ ] Budgetlarm
- [ ] Prenumeration på larm bekräftad

## 5. Drive

- [ ] README med texten i `docs/information-till-djs.md` i roten av den delade enheten, och en
      påminnelse till DJ:arna om att läsa den. Skriv datumet i loggen (R10 punkt 9)

## Logg

| Datum | Steg | Vem | Anteckning |
|-------|------|-----|------------|
| 2026-12-22 | specify-cli v1.5.1 installerat | ägaren | `uv tool install --force specify-cli --from git+https://github.com/github/spec-kit.git@v1.5.1`. Varje maskin som kör Spec Kit behöver samma version |
| 2026-12-22 | Projektboarden skapad och länkad till repot | Claude Code | `gh project create` med fälten Spec (text), Framdrift (text), Prioritet (P1–P5), och Status med Spec Kits steg |
| 2026-12-22 | Miljön `bocka-av` begränsad till grenen `main` | Claude Code | `deployment_branch_policy` med `custom_branch_policies` och grenpolicyn `main`. Innan dess fick alla grenar använda miljön |
| 2026-12-22 | Deploy-nyckeln *bocka-av* med skrivrätt, privata delen som `BOCKA_AV_NYCKEL` i miljön `bocka-av` | Claude Code | ed25519, skapad lokalt och raderad efter `gh secret set`. Rulesetet `main` låter deploy-nycklar gå förbi. Provad: avbockningen av #26 pushades till `main` |
| 2026-12-22 | `PROJEKT_TOKEN` i miljön `bocka-av` och repo-variabeln `PROJEKT_NUMMER` = 2 | ägaren, Claude Code | Fine-grained token med Zappiamo-AB som ägare och Projects läs och skriv. Går ut 2027-12-12: rotera innan dess (#5) |
| 2026-12-25 | CodeScenes PR-integration påslagen med grindarna som kod, och kontrollen `CodeScene Code Health Review (main)` krävd i rulesetet `main`, knuten till appen `codescene-access` | ägaren, Claude Code | Provat: en PR utan kod fick en grön kontroll (#47), ett påhittat brott mot de kritiska reglerna fick en röd kontroll (#45). Projektet i CodeScene ska ha "Configuration as code" valt, annars läses inte `.codescene/custom-quality-gates.json` (R12) |
| 2026-12-25 | Organisationens förvalda plats för loggar satt till `europe-north2` | ägaren, Claude Code | Ägaren gav sig själv Organization Administrator och Logs Configuration Writer på organisationen i konsolen. Därefter `gcloud logging settings update --organization=… --storage-location=europe-north2`, kontrollerat med `gcloud logging settings describe`. Gäller projekt som skapas efteråt (R13 punkt 3.1) |
