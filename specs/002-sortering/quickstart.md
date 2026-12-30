# Snabbguide: så visas att sorteringen fungerar

Kommandona är för fish på macOS. Alla filer och namn är påhittade (R7). En agentsession läser
aldrig riktiga filnamn, taggar eller loggar från prod (R10 punkt 3).

## 1. Lokalt, utan Drive

Förutsättning: `make install` med Node 24 först i PATH.

```fish
make check   # typer, lint, arkitektur, enhet och integration, täckning, kravmatrisen
make e2e     # acceptansscenarierna med en Drive i minnet och påhittade ljudfiler
```

Förväntat: grönt. Kravmatrisen (`make kravmatris`) visar ett test per scenario i
[spec.md](./spec.md) som är byggt, märkt `// scenario: 002 usN_sM`. `doman` i `src/sortering/`
har 100 % grentäckning (constitution II).

Scenarier som visar princip VIII lokalt:

| Scenario | Vad testet gör | Förväntat |
|----------|----------------|-----------|
| US1 s5 | Drive i minnet kastar ett fel i en flytt, sedan en ny körning | Filen finns på ett ställe, samma MD5 |
| US1 s6 | Platsen är upptagen av en fil med annat innehåll | Båda orörda, den nya i `Manuell hantering` |
| US1 s11 | Två körningar efter varandra utan nya filer | Inga nya flyttrader |
| R15 punkt 5 | Två filer med samma taggar i samma körning, sedan en omkörning | Den som skapades först i Sorterat båda gångerna |
| R18 punkt 2 | Avbrott efter uppackningen, sedan en ny körning | Posterna finns en gång, zip-filen i `Manuell hantering` |
| US1 s12 | Schemat i `installningar.json`, domänens funktion för nästa körning och en fil som läggs 03:30 | Första körningen som tar filen startar 07:00, ingen körning 03:00–07:00 |

## 2. Testmiljön

Förutsättning: #15–#17 klara. Testmiljöns delade enhet har mapparna i
[contracts/jobbet.md](./contracts/jobbet.md) och påhittade filer.

Efter varje merge kör CI röktestet (`tests/rok/`): det lägger en påhittad fil i Osorterat,
startar jobbet och kontrollerar platsen och revisionsraden. Beviset sparas som artefakt.

För hand, med testprojektets id i `GCP_PROJEKT`:

```fish
gcloud run jobs execute sortering --region=europe-north2 --project=$GCP_PROJEKT --args=--prov --wait
gcloud run jobs execute sortering --region=europe-north2 --project=$GCP_PROJEKT --wait
make sammanstallning MILJO=test
```

Förväntat: provkörningen listar besluten utan att något flyttas (US4 s1), och den riktiga
körningen gör samma sak.

## 3. Prod, före första körningen

1. README med texten i `docs/information-till-djs.md` ligger i roten av den delade enheten,
   och DJ:arna har fått en påminnelse (R10 punkt 9, `docs/drift.md` avsnitt 5).
2. Mapparna finns, schemat är pausat och spärren `SORTERING` är `begransad` (R15 punkt 10 och 11).
3. En provkörning i prod. Ägaren läser sammanställningen.
4. Schemat startas. Ägaren lägger en egen påhittad fil i Osorterat och ser den i Sorterat
   inom 15 minuter (SC-001).
5. Demo med DJ:s innan nästa user story påbörjas (constitution I).

## 3a. Den begränsade körningen i prod, före steg 4 i avsnitt 3

Kommandona står i [contracts/jobbet.md](./contracts/jobbet.md), avsnittet *Kommandot*. Ägaren kör dem.

1. Steg 1 och 2 i avsnitt 3 är klara, också påminnelsen till DJ:arna, och `Manuell hantering` och
   `Dubbletter` finns i enheten. Ingen fil har lagts i Osorterat de senaste 5 minuterna.
2. Provkörningen med `--hogst=20`. Ägaren läser vilka låtar det blir och vart de skulle hamna i
   revisionsraderna:

   ```fish
   gcloud logging read 'resource.labels.job_name="sortering" AND jsonPayload.logg="revision" AND jsonPayload.korning="<körningens namn>"' --project=$GCP_PROJEKT --order=asc --format='table(jsonPayload.prov,jsonPayload.namnFore,jsonPayload.mappEfter,jsonPayload.namnEfter)'
   ```

   Körningens namn, till exempel `sortering-abc12`, skrivs ut av kommandot som startade den. Filtrera
   alltid på det: `--freshness` gäller inte tillsammans med `--order=asc`, och då kommer också äldre
   provkörningar med. `make sammanstallning MILJO=prod` visar bara antalen och filerna till `Manuell hantering`.
3. Körningen med `--hogst=20`. Ägaren tittar på låtarna i Sorterat och i Rekordbox eller Serato.
4. Fler omgångar, minst 2 minuter efter att den förra är klar (R16), eller starten (T104).

## 4. Serato (US3, SC-006)

Görs när US3 byggs: en påhittad fil med cue points från Serato, en tagg skriven av tjänsten i
testmiljön, och filen öppnad i Serato. Cue points ska vara kvar.
