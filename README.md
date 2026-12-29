# Musiksortering

Sorterar musikfiler i Google Drive. Filerna flyttas från en osorterad mapp till en sorterad mapp
med en hierarki för genre, artist och låt.

Sorteringen är till för DJ:s som spelar för DJ Piggvar. Med en fast struktur kan de synka ned
filerna till sina datorer och dela cue points. De kan också skapa spellistor inför spelningar
i Serato, Rekordbox och andra DJ-program.

## Status

Projektet är i uppstart. Teknikstacken är beslutad i
[R1](specs/001-arbetssatt/research/R1-teknikstack.md): TypeScript i ett Cloud Run-jobb i
`europe-north2`. Kvar innan första spec är uppstartens lappar på
[projektboarden](https://github.com/orgs/Zappiamo-AB/projects/2), till exempel verktygskedjan
och arkitekturkontrollen.

## Arbetssätt

Projektet utvecklas specdrivet med GitHub Spec Kit och Claude Code:
spec → clarify → plan → tasks → analyze → implement.

| Var | Vad |
|-----|-----|
| `CLAUDE.md` | Regler för agenten |
| `.specify/memory/constitution.md` | Projektets constitution |
| `specs/` | Specarna. `001-arbetssatt` beskriver arbetssättet |
| `docs/uppstartschecklista.md` | Det som ska vara klart innan första spec och första merge |
| `docs/drift.md` | Engångssteg och driftlogg |
| `docs/grindar.md` | Arkitekturgrinden, täckningsgrinden, kravmatrisens grind och måtten i varje PR |
| `docs/autonomt.md` | Autonoma sessioner |
| `.claude/agents/`, `.claude/skills/` | Subagenterna och skillsen |
| `scripts/` | Hookarna och arbetssättets verktyg (Python, bara standardbiblioteket) |

Repot är publikt. Inga riktiga personuppgifter, användardata, filnamn från den riktiga
musikmappen, loggar eller miljöns id hamnar i repot. Testdata är påhittade.

## Licens

All rätt förbehålls, Zappiamo AB. Se [R1](specs/001-arbetssatt/research/R1-teknikstack.md).

## Ursprung

Skapat från [projektmallen](https://github.com/Zappiamo-AB/projektmall) version 1.7.0
(2026-12-22) och initierat med specify-cli v1.5.1. Uppdaterat till mallens version 1.8.0
(2026-12-22, grindarna för arkitektur, täckning och kravmatris och måtten i varje PR, R8) i #23.
Katalogerna ovanför de skyddade filerna hör till skyddet sedan #94 (R6 punkt 3), från mallens
version 1.19.0 (2026-12-29, Zappiamo-AB/projektmall#45). Versionerna 1.9.0–1.18.0 är inte
införda.
