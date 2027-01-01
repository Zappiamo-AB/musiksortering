# Uppstartschecklista

Bocka av och skriv datum. Manuella och externa steg sorteras efter ledtid och loggas i `docs/drift.md`.

## A. Innan repot skapas

- [ ] GitHub-organisation och ägarkonto bestämda
- [ ] Git-identitet per katalog (`includeIf` i gitconfig) och rätt SSH-nyckel
- [ ] `gh` inloggad med rättigheten `workflow`
- [ ] `uv` och Python 3.11 eller senare installerade (Spec Kit och arbetssättets prov)
- [ ] Commit-adress: noreply-adress satt i alla gitconfig-filer innan första commit
- [ ] Organisationen: tvåfaktor krävs, förval av säkerhet för nya repon, appar bara på valda repon
- [ ] Molnkonto och region valda. Plattformens begränsningar (regioner, policyer) lästa och noterade
- [ ] Domän och DNS-leverantör kända. DNS-poster läggs in innan adressen provas första gången
- [ ] Ansökningar med handläggningstid inskickade (t.ex. produktionsåtkomst för mejl)
- [ ] AI-budget: abonnemangets tak, hur många parallella sessioner och om CI-granskningen delar taket

## B. Första frågerundan till specen

- [ ] Teknikstack vald utifrån domänen: samma logik i webbläsare och server? kall start? tjänster? kostnad?
- [ ] Arbetssättet i en egen spec, skild från domänens
- [ ] Vem redigerar innehållet, hur ofta, och behövs CMS eller admin?
- [x] Juridik: juridisk person, integritet, personuppgiftsbiträden, villkor, moms (2026-12-24, R10)
- [ ] Miljöer: local, test, prod, och hur test skiljer sig från prod
- [ ] Kostnadsmål per månad
- [x] Vilka liknande system ska benchmarkas, och vem ska läsa benchmarken? (2026-12-24, R11)
- [ ] Bildpolicy, om sajten har bilder
- [ ] Designsystem: finns det, och vad är master? Stäm av mot specens flöde innan komponenter byggs

## C. Setup innan första implementation

- [ ] Säkerhetsbaslinje: hemlighetsskanning och push-skydd, Dependabot med regler för bot-PR:er,
      SHA-fästa actions, låsta CLI-verktyg i driftsättningen. Publikt repo: även SECURITY.md och
      privat rapportering, innan repot blir publikt
- [ ] Publikt repo (R7): inga riktiga personuppgifter, användardata, loggar eller miljöns id i
      repot, inget `pull_request_target`, OIDC låst till repot och `main`, licensfil eller beslut
      om att all rätt förbehålls. Ett privat repo har sitt skäl i R1
- [ ] Hemligheter: rotationsrutin provad och nästa rotation i kalendern
- [ ] Innehållsriktlinje, om projektet har texter (tilltal, längd, inga påhittade fakta)
- [ ] Constitution anpassad från mallen och godkänd
- [ ] Repot skapat från mallen (`gh repo create --template`), mallens constitution återställd
      efter `specify init`, och `README.md` och `SECURITY.md` beskriver projektet, inte mallen
- [ ] Ruleset `main` på standardgrenen: PR krävs, kontrollerna "Arbetssättets verktyg" och
      "Projektets kontroller" krävs, ingen force-push och ingen borttagning, för alla. Bara
      deploy-nycklar får gå förbi, så att avbockningen kan pusha (klassiskt grenskydd kan inte
      göra det undantaget)
- [ ] Miljön `bocka-av`, som bara `main` får använda, med hemligheterna `BOCKA_AV_NYCKEL` (privat
      del av en deploy-nyckel med skrivrätt) och `PROJEKT_TOKEN` (token med skrivrätt till
      projektboarden), och repo-variabeln `PROJEKT_NUMMER` (boardens nummer). Boarden ägs av en organisation, inte ett personligt konto
- [ ] Hemligheten `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`) för agentgranskningen, och
      etiketterna `granska-igen` och `konflikt`
- [ ] Om autonoma sessioner ska användas (`docs/autonomt.md`, *Sätta upp sandlådan*):
      GitHub-appen installerad bara på repot, `agent/projekt.json` ifylld, repo-variabeln
      `AGENT_APP` med appens namn, kontrollen *Ägarens godkännande* krävd i rulesetet efter
      första mergen, 1Password-valvet med tjänstekontot, och skydden prövade med en session
      som försöker skriva en skyddad fil och nå en värd utanför listan
- [ ] Automatisk borttagning av grenar efter merge
- [x] CodeScene kopplat, MCP installerad och sessionen omstartad. Kontrollera att CodeScene stöder projektets språk (2026-12-25, R12: PR-integrationen med grindarna som kod och kontrollen krävd i rulesetet)
- [ ] `Makefile` med `install`, `check`, `test` och `e2e`, oavsett språk
- [ ] `python3` först i PATH är 3.12 eller nyare för arbetssättets hookar (R9 punkt 9), och `tests/unit/test_*skydd*.py` är gröna
- [ ] `.claude/omraden.json` har testfilernas mönster för det valda språket
- [ ] Projektboard med fälten Status, Spec, Prioritet och Framdrift, och platshållarna i `.claude/agents/efterarbetare.md` ifyllda
- [x] Budgetlarm skapat (2026-12-26, #14)
- [x] CI-driftsättning och OIDC (låst till repot) provade med en tom ändring (2026-12-28, R15, #16)
- [x] Drift utan nyckelfiler: tjänsten kör med en identitet knuten till resursen, och nyckelskapande är avstängt där det går (2026-12-28, R14, #15)
- [x] Testmiljö planerad (senast när riktiga personuppgifter eller mejl kommer in) (2026-12-29, R14, R23, #17)
- [ ] Arkitekturkontroll i CI med ett test som visar att den fångar brott
- [ ] Granskningsjobb för PR-bilder med `paths-ignore`
- [ ] Första PR:n har fått en agentgranskning i CI, och `konflikter.yml` har kört utan fel
- [ ] Första mergen med "Klara uppgifter" har bockats av i `tasks.md` och fått framdriften på
      boarden; squash som standard
- [ ] `.claude/settings.json` med läsande kommandon och projektets verktyg tillåtna (inte python3/node)
- [ ] Låsta beroenden; `make check` går att köra i en ny worktree
- [ ] E2E-tester i mobil viewport
- [ ] CI-tider mätta och cache för tunga steg
- [ ] Framdriftsvy i det verktyg ägaren tittar i
- [ ] Ett beslut per fil (research/ med index), och alla löpnummer (task-id, beslut, krav,
      scenarier) från ett gemensamt reservationsverktyg med CI-kontroll mot dubbletter i öppna PR:er
- [ ] `config/grindar.json` ifylld för språket, adaptrar för språk utan adapter i mallen, och
      grindarna i `make check` (`docs/grindar.md`)
- [ ] Arkitekturgrind med baslinje (cykler, dubbletter, filer som ändras ihop)
- [ ] Täckning på alla testnivåer (LCOV per nivå), kravet på grentäckning i domänlagret
      (`tackning.krav`) och scenariomärkning av tester, med täckningens och kravmatrisens
      baslinjer
- [ ] Tidsgräns på varje testkommando
- [ ] Alla worktrees under en gemensam katalog som sessionerna har behörighet till
- [ ] Ägarens skal och operativsystem i CLAUDE.md
- [x] Röktest i testmiljön genom hela kedjan (2026-12-29, R23 punkt 1, #17, #70)
- [x] Provmejl till varje mottagaradress. Driftgruppen är provad (2026-12-26, R13 punkt 5),
      larmet från jobbet också (2026-12-30, T102) och faktureringsadministratörerna (2027-01-01, #56)
- [x] Plan för demo med riktiga användare efter första storyn (#20). En demo med två DJ:er är gjord
      2026-12-30, och de kommande är T117, T136 och T137 i `specs/002-sortering/tasks.md`
