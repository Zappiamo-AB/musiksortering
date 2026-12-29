# R23. Testmiljön och röktestet (2026-12-29)

Del av [research för 001-arbetssatt](../research.md). Uppgift T158, issue #17, fas-kort #63.

**Bakgrund**: Constitution VI kräver att en merge till `main` driftsätter till test, kör röktester
och sedan driftsätter till prod, och VII att röktestet går genom hela kedjan. R15 punkt 1 lägger
röktestet mellan test och prod. Jobbet finns inte än: T064 och T065 i spec 002 väntar på #17, och
röktestet genom hela kedjan behöver jobbet. R22 punkt 5 i spec 002 lägger röktestet i `tests/rok/`.

**Beslut** (ägarens beslut 2026-12-29):

1. **Röktestet växer i tre steg**, i samma test, så att #17 och jobbet inte väntar på varandra:

   | Steg | Vad röktestet provar |
   |------|----------------------|
   | #17 (T159, T160) | Inloggningen med OIDC efter `tofu apply` i test, mapparna `Osorterat` och `Sorterat` i roten av testmiljöns delade enhet, en påhittad fil uppladdad i `Osorterat`, och dess mapp och MD5 lästa ur Drive |
   | PR B för #70 (T065) | Också jobbet: en körning med slutkod 0 och driftposterna för start och slut |
   | Skiva 1 (T082) | Också sorteringen: platsen i `Sorterat` och revisionsraden |

   Hur det andra steget görs står i R24 punkt 8 i spec 002. #17 stängs med det första steget.
   Raden "Röktest i testmiljön genom hela kedjan" i `docs/uppstartschecklista.md` bockas av när
   röktestet har kört jobbet, efter mergen av PR B (T163 i spec 002).
2. **Identiteten**: röktestet är `sortering-ci` i test-projektet, som blir medlem i
   *Musiksortering testmiljö* med rollen *Innehållshanterare*. Rollen behövs för att lägga
   filen i papperskorgen efteråt (R14, underlaget). Prods `sortering-ci` blir aldrig medlem i
   en delad enhet. Röktestet lägger alltså filen som en DJ gör, och jobbet sorterar den som sig
   självt. Inga nya IAM-roller behövs: `roles/iam.workloadIdentityUser` på kontot (R15 punkt 4)
   ger redan rätten att hämta en token för det, och `google-github-actions/auth` tar emot scopet
   för Drive.
3. **Eget jobb** `roktest` i `driftsatt.yml`, i miljön `test`, efter `test` och före `prod`. Ett
   rött röktest stoppar prod, och det går att köra om utan en ny `apply` i test. Bara den senaste
   körningen på `main` får köras om: en omkörning använder sin egen commit, och blir röktestet
   grönt körs också prod med den. Jobbet får `id-token: write`, som därmed finns i tre jobb (R15
   punkt 8). Det maskerar projektets nummer först, har `timeout-minutes` och checkar ut utan
   sparad token, som de andra jobben. Inget villkor (`if`, `continue-on-error`) får låta prod gå
   vidare efter ett rött röktest.
4. **Token**: paketen installeras före inloggningen. Actionen ger en token med bara scopet för
   Drive och 10 minuters livstid, utan att skriva en fil med uppgifter eller sätta
   miljövariabler. Bara steget som kör röktestet får token. `id-token: write` gäller hela
   jobbet, så paketen installeras med `npm ci --ignore-scripts`, som inte kör paketens
   installationsskript. Vitest och dess beroenden körs ändå i jobbet. Det godtas, eftersom
   versionerna är låsta och identiteten bara når test-projektet och testenheten. Från T065 hämtar
   en andra inloggning en egen token för Cloud Run och Cloud Logging (R24 punkt 8 i spec 002).
5. **Den delade enhetens id** är en ny miljöhemlighet i `test`, `DELAD_ENHET`, med samma namn som
   jobbets miljövariabel (`contracts/konfiguration.md` i spec 002). Ägaren lägger in den före
   mergen (R15 punkt 6).
6. **Filen** är en tyst WAV-fil som testet bygger i minnet, så ingen ljudfil finns i repot och
   inga filer behöver ligga kvar i testenheten. Namnet är `roktest-<körning>-<försök>.wav`. Testet
   lägger bara sin egen fil i papperskorgen, också när en kontroll fallerar, och Drive tömmer
   papperskorgen efter 30 dagar. Testet raderar aldrig för gott. En körning som avbryts mitt i,
   eller en uppladdning där Drives svar uteblir, kan lämna en fil i `Osorterat`, och ägaren tar då
   bort den för hand. Testet gör inga omförsök: vid ett tillfälligt fel körs jobbet om (punkt 3).
7. **Det som syns publikt**: loggen och artefakten går att läsa av alla som är inloggade på
   GitHub, och maskeringen gäller bara loggen. Beviset (`roktest.json`, som artefakt) har bara
   filnamnet, mappens namn, om MD5 stämde, tiden och utfallet. Varken beviset eller ett fel från
   Drive visar enhetens id, filernas id, adressen till anropet eller svarets text: ett fel visar
   vilket steg det gäller och HTTP-statusen.
8. **Kommandot** är `make rok`, med en total tidsgräns på 120 sekunder (R9 punkt 5). Det ingår
   inte i `make check`, och saknas token eller enhetens id fallerar det i stället för att hoppa över.
   Testet använder `fetch` mot Drives API. `@googleapis/drive` kommer med T068.
9. **Ordningen**: medlemskapet och hemligheten finns före mergen, annars stoppar röktestet prod.
   Utfallet av den första körningen skrivs i #17, och raden i `docs/drift.md` läggs till i PR B.
   Misslyckas den öppnas #17 igen.

Underlag, kontrollerat 2026-12-29:

| Vad | Iakttagelse | Källa |
|-----|-------------|-------|
| Token med scope | `token_format: access_token` med `access_token_scopes` och `access_token_lifetime`. "You will also need to customize the `access_token_scopes` value to correspond to the OAuth scopes required for the API(s) you will access" | github.com/google-github-actions/auth, README för v3.1.0 |
| Maskering av token | Actionen anropar `setSecret` på token innan den blir en utdata | samma, `src/main.ts` |
| Uppgifter i en fil | `create_credentials_file` är `true` som förval, och `export_environment_variables` går att stänga av | samma, `action.yml` |
| Rätten att hämta en token | `roles/iam.workloadIdentityUser` har `iam.serviceAccounts.getAccessToken` | docs.cloud.google.com/iam/docs/roles-permissions/iam |
| Delade enheter | `supportsAllDrives=true` krävs för bland annat `files.get`, `files.list`, `files.create` och `files.update`. En sökning i en enhet har `corpora=drive`, `driveId` och `includeItemsFromAllDrives=true` | developers.google.com/workspace/drive/api/guides/enable-shareddrives |
| Ett rött jobb | "If a job fails or is skipped, all jobs that need it are skipped unless the jobs use a conditional expression that causes the job to continue" | docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax |
| Artefakter | "People who are signed into GitHub and have read access to a repository can download workflow artifacts" | docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts |

**Inte kontrollerat**:

- Att en token med Drive-scopet går att hämta genom den federerade identiteten. R14 punkt 7
  visade det för `sortering-jobb` med en annan roll. Den första körningen visar det.
- Vilka scope en token har inne i ett Cloud Run-jobb (R14). Det kräver ett driftsatt jobb och
  provas efter mergen av PR B (T163 i spec 002), före skiva 1.

**Motivering**: Ett litet röktest nu gör att prod redan före jobbet stoppas när testmiljön,
inloggningen eller medlemskapet är trasigt, och PR B behöver bara lägga till körningen av jobbet. En egen
identitet i Drive håller isär den som lägger filen och den som sorterar den.

**Alternativ som övervägdes**:

- **Vänta med röktestet till PR B**: jobbet och röktestet skulle bli en stor PR, och #17 skulle
  fortsätta vänta på jobbet.
- **CI tar identiteten för `sortering-jobb`**: provar jobbets eget medlemskap, men CI får en roll
  till, och testet kan inte skilja ett fel hos jobbet från ett fel hos testet.
- **Röktestet som steg i jobbet `test`**: ett jobb mindre, men en omkörning gör också `apply`.
- **Enhetens id i en variabel**: syns i den publika loggen (R15 punkt 6).
- **En fast ljudfil i testenheten**: måste läggas dit för hand och återställas efter varje körning
  när jobbet flyttar den.
