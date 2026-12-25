# R12. CodeScene i PR:erna (2026-12-25)

Del av [research för 001-arbetssatt](../research.md).

**Bakgrund**: Konstitutionen, princip III, kräver Code Health ≥ 9 för ny och ändrad kod (nya filer
10,0), att ingen fil får lägre betyg och att en kritisk regel fäller grinden även vid hög poäng.
Lokalt håller CodeScenes MCP-server grinden (`CLAUDE.md`, *Kodhälsa*). Repot är kopplat till
CodeScene Cloud (projektet *musiksortering*), och CodeScenes GitHub-app är installerad i
organisationen, men PR:erna fick ingen kontroll från CodeScene förrän PR-integrationen slogs på.
Issue #8.

**Beslut** (ägarens beslut 2026-12-25):

1. **PR-integrationen är påslagen** för projektet i CodeScene. Ägaren gör det i CodeScenes
   webbgränssnitt, under *Project configuration → Pull Request Integration*: "Enable pull
   request integration for this project" och "Configuration as code". Källan nedan beskriver
   inget API för det.
2. **Grindarna står som kod** i `.codescene/custom-quality-gates.json`. CodeScene läser filen
   från grenen som granskas, så en ändring på `main` gäller en gren först efter en ombasering.

   | Grind | Läge | Skäl |
   |-------|------|------|
   | `critical_health_rules` | på | En kritisk regel fäller grinden även vid hög poäng (III) |
   | `new_code_health` | på | Nya filer ska ha 10,0 (III). Grinden fäller en ny fil under 10,00 (CodeScenes kontroll i #45). Kravet på ≥ 9 för ändrad kod håller MCP-grinden lokalt |
   | `hotspot_decline` | på | Ingen fil får lägre betyg (III). CodeScene har bara grinden för hotspots, så sänkningar i andra filer fångas av MCP-grinden lokalt |
   | `advisory_health_rules` | av | Strängare än ≥ 9: varje ny rådgivande anmärkning skulle fälla. Ägaren kan slå på den senare |
   | `refactoring_goals`, `supervise_goals` | av | Projektet har inga mål i CodeScene |
   | `codeowners_for_critical_code` | av | Repot har ingen CODEOWNERS |

3. **Kontrollen är obligatorisk när den är relevant**, alltså när PR:en ändrar kod som CodeScene
   analyserar, och inte för en PR som bara ändrar dokumentation. Kontrollen heter
   `CodeScene Code Health Review (main)` och kommer från appen `codescene-access`. CodeScene
   rapporterar den på varje PR mot `main`: på en PR utan kod blir den grön med "No application
   code in the PR — skipped Code Health checks" (provat i #47, 2026-12-25). Därför krävs den
   direkt i rulesetet `main`, knuten till appen, och inget eget jobb i CI behövs. Ett påhittat
   brott mot de kritiska reglerna gav en röd kontroll med profilen *Custom Configuration* (#45),
   så CodeScene läser filen i punkt 2.

**Motivering**: Grindarna i CI fångar en del av det som MCP-grinden missar när en session hoppar
över den: kritiska regler, nya filer under 10,0 och hotspots med lägre betyg. Resten (≥ 9 för
ändrad kod och lägre betyg i filer som inte är hotspots) hålls bara lokalt, se tabellen i punkt 2.
Agentgranskningen läser redan CodeScenes läge (`.github/workflows/agentgranskning.yml`).
Grindarna som kod går att granska i en PR och följer grenen.

**Alternativ som övervägdes**:

- Bara en profil i webbgränssnittet ("The Bare Minimum"): syns inte i repot och kan ändras utan PR.
- `advisory_health_rules` påslagen: strängare än konstitutionen.
- Ett eget jobb i CI som väntar på CodeScene bara när kod ändras: behövs inte, eftersom
  CodeScene rapporterar också på PR:er utan kod.

**Följd**: Går CodeScene inte att nå kan ingen PR mergas, eftersom bara deploy-nycklar får gå
förbi rulesetet. Då tar ägaren tillfälligt bort kravet och skriver det i loggen i
`docs/drift.md`. Samma sak gäller om CodeScene inte rapporterar på PR:er från
Dependabot. Det är inte provat än, eftersom ingen sådan PR har funnits, och prövas på den första.

**Källa**: CodeScenes guide för PR-integrationen,
https://codescene.io/docs/guides/pr-integration/integrate-into-ci-cd.html (läst 2026-12-25).
