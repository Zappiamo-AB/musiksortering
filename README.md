# Musiksortering

Sorterar musikfiler i Google Drive. Filerna flyttas från en osorterad mapp till en sorterad mapp
med en mapp per genre.

Sorteringen är till för DJ:s som spelar för DJ Piggvar. Med en fast struktur kan de synka ned
filerna till sina datorer och dela cue points. De kan också skapa spellistor inför spelningar
i Serato, Rekordbox och andra DJ-program.

## Status

Den första versionen av sorteringen ([spec 002](specs/002-sortering/spec.md)) är byggd och körs i ett
Cloud Run-jobb i `europe-north2`, skrivet i TypeScript
([R1](specs/001-arbetssatt/research/R1-teknikstack.md)). Zip-filer och resten av specen
byggs i de följande faserna i [`tasks.md`](specs/002-sortering/tasks.md). Läget syns på
[projektboarden](https://github.com/orgs/Zappiamo-AB/projects/2), och det som är driftsatt står i
[`docs/drift.md`](docs/drift.md).

## Genreredigeraren

En terminal-app för macOS som ändrar genre, titel och artist i lokala ljudfiler, till exempel
innan de läggs i Osorterat. Den visar genretaggarna som finns i Sorterat och föreslår en DJ-tagg
för låtar som har en annan genre. Förslagen är gissningar och skrivs först när du väljer dem.

Installera den med en rad i Terminal. Det kräver ingen klon, och [uv](https://docs.astral.sh/uv/)
hämtas om det saknas:

```sh
curl -fLsS https://raw.githubusercontent.com/Zappiamo-AB/musiksortering/main/verktyg/genreredigerare/installera.sh | sh
```

Dubbelklicka sedan på *Genreredigeraren* på skrivbordet. Den öppnar `Manuell hantering` i Google Drive
för datorn och hämtar den senaste versionen från `main` vid varje start.

Med fish går den också att installera från klonen, med kommandot `genre`.
Det kräver uv (`brew install uv`) och fish:

```fish
git pull
fish verktyg/genreredigerare/installera.fish
```

Kör samma kommandon igen för att uppdatera. Starta den med mappen som låtarna ligger i:

```fish
genre <mapp>
```

| Tangent | Gör |
|---------|-----|
| Mellanslag, `a` | Markera en låt, alla eller inga |
| `g` | Byt genre på de markerade låtarna. Förslagen ligger överst med ★ |
| `t`, `r` | Ändra titel eller artist på en låt |
| `o` | Flytta från Manuell hantering eller Dubbletter till Osorterat |
| `/` | Sök |
| `u` | Ångra det senaste |
| `q` | Avsluta |

En ny genre skapas genom att skriva en genretagg som inte finns i Sorterat, till exempel
`1 HOUSE ORKESTER`. Enter väljer den översta raden, så välj `+ Skapa ny: …` längst ned om andra genrer
visas ovanför (`u` ångrar). Appen visar mappen den ger (`House/Orkester`) och signerar taggen när du bekräftar,
och sorteringen skapar mappen när låten sorteras. Taggen ska börja med en siffra och ett mellanslag.
Skriv bindestreck i ord som hör ihop: `3 HIP-HOP` ger `Hip-hop`, men `3 HIP HOP` ger `Hip/Hop`. En mapp
som skapas för hand i Sorterat blir ingen genre.

Har låten redan en ny genretagg väljs den gröna raden `+ Skapa genren: …` i genrevalet. Flyttas låten med
`o` utan att genren är skapad visar appen en ruta: Enter skapar genren och flyttar, `f` flyttar ändå och
Esc avbryter. En tagg som inte kan bli en genre, som `Deep House`, är gul i genrevalet, och då går det bara
att flytta ändå eller avbryta. Byt genre med `g` i stället.

Utan installation går den att köra från klonen med `make genrer MAPP=<mapp>`.

Sorterat hittas automatiskt i Google Drive för datorn. Ange en annan mapp med
`--sorterat <mapp>`. Ändringarna loggas bara på datorn, i
`~/.local/state/genreredigerare/andringar.jsonl`. Avbryts en ändring så att låten inte går att
återställa, till exempel för att Google Drive kopplas från, finns den orörda låten i mappen `raddade`
bredvid loggen.

Avinstallera:

```fish
rm -r ~/.local/share/genreredigerare ~/.config/fish/functions/genre.fish
```

Installerades den med raden i Terminal tar du bort `~/.local/share/genreredigerare` och
`Genreredigeraren.command` på skrivbordet. Hämtade skriptet uv ligger det kvar i `~/.local/bin`
(`uv` och `uvx`).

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
| `verktyg/genreredigerare/` | Genreredigeraren (R25). Proven ligger i `tests/genreredigerare/` |
| `scripts/` | Hookarna och arbetssättets verktyg (Python, bara standardbiblioteket) |

Repot är publikt. Inga riktiga personuppgifter, användardata, filnamn från den riktiga
musikmappen, loggar eller miljöns id hamnar i repot. Testdata är påhittade.

## Licens

All rätt förbehålls, Zappiamo AB. Se [R1](specs/001-arbetssatt/research/R1-teknikstack.md).

Undantag: genreredigeraren i `verktyg/genreredigerare/` och dess prov i `tests/genreredigerare/` har
licensen [GPL-2.0-or-later](verktyg/genreredigerare/COPYING), eftersom den använder mutagen. Se
[R25](specs/001-arbetssatt/research/R25-genreredigeraren.md).

## Ursprung

Skapat från [projektmallen](https://github.com/Zappiamo-AB/projektmall) version 1.7.0
(2026-12-22) och initierat med specify-cli v1.5.1. Uppdaterat till mallens version 1.8.0
(2026-12-22, grindarna för arkitektur, täckning och kravmatris och måtten i varje PR, R8) i #23.
Katalogerna ovanför de skyddade filerna hör till skyddet sedan #94 (R6 punkt 3), från mallens
version 1.19.0 (2026-12-29, Zappiamo-AB/projektmall#45). Versionerna 1.9.0–1.18.0 är inte
införda.
