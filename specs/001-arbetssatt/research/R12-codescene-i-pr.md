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
   webbgränssnitt (det finns inget API för det enligt källan nedan).
2. **Grindarna står som kod** i `.codescene/custom-quality-gates.json`. CodeScene läser filen
   från grenen som granskas, så en ändring på `main` gäller en gren först efter en ombasering.

   | Grind | Läge | Skäl |
   |-------|------|------|
   | `critical_health_rules` | på | En kritisk regel fäller grinden även vid hög poäng (III) |
   | `new_code_health` | på | Ny kod ska ha 10,0 (III) |
   | `hotspot_decline` | på | Ingen fil får lägre betyg (III). CodeScene har bara grinden för hotspots, så sänkningar i andra filer fångas av MCP-grinden lokalt |
   | `advisory_health_rules` | av | Strängare än ≥ 9: varje ny rådgivande anmärkning skulle fälla. Ägaren kan slå på den senare |
   | `refactoring_goals`, `supervise_goals` | av | Projektet har inga mål i CodeScene |
   | `codeowners_for_critical_code` | av | Repot har ingen CODEOWNERS |

3. **Kontrollen är obligatorisk när den är relevant**, alltså när PR:en ändrar kod som CodeScene
   analyserar, och inte för en PR som bara ändrar dokumentation. Ett ruleset kan inte kräva en
   kontroll bara för vissa sökvägar. Hur kravet görs beror på hur CodeScene beter sig på en PR
   utan kod, och det skrivs här när det är provat (T043).

**Motivering**: Grindarna i CI fångar det som MCP-grinden missar när en session hoppar över den,
och agentgranskningen läser redan CodeScenes läge (`.github/workflows/agentgranskning.yml`).
Grindarna som kod går att granska i en PR och följer grenen.

**Alternativ som övervägdes**:

- Bara en profil i webbgränssnittet ("The Bare Minimum"): syns inte i repot och kan ändras utan PR.
- `advisory_health_rules` påslagen: strängare än konstitutionen.

**Källa**: CodeScenes guide för PR-integrationen,
https://codescene.io/docs/guides/pr-integration/integrate-into-ci-cd.html (läst 2026-12-25).
