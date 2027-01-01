# Projektets gemensamma gränssnitt för kontrollerna (R9, constitution II, III och VII).
#
# `make check` kör formateringen, konfigurationens kontroll, den strikta typkontrollen, lint,
# arkitekturkontrollen, testerna, täckningsgrinden, kravmatrisens grind, arkitekturgrinden,
# infrastrukturens kontroller, lint för Python, hookarnas Python-prov och genreredigerarens prov, i
# den ordningen.
# Infrastrukturens kontroller
# (`make infrakontroll`) är `tofu fmt -check` för infra/ och tests/infra/, och `tofu validate` och
# `tofu test` med en mockad provider för varje rotmodul under infra/ (R13 punkt 7).
# scripts/infrakontroll.py kör rotmodulerna samtidigt (R9 punkt 11). Varje testkommando har en
# total tidsgräns som scripts/tidsgrans.py sätter (R9 punkt 5). Verktygen körs med
# `npx --no-install`, som aldrig hämtar paket: kör `make install` först.
#
# OpenTofus providers sparas i ~/.cache/opentofu-providers, som alla worktrees delar (R9 punkt 11).
# En annan katalog väljs med miljövariabeln TF_PLUGIN_CACHE_DIR.
#
# Lint för Python, hookarnas Python-prov och genreredigerarens prov körs lokalt men inte i CI-jobbet
# Projektets kontroller, eftersom jobbet Arbetssättets verktyg redan kör dem (R9 punkt 6 och 8, R25
# punkt 6):
# `make check PYTHONPROV=nej`. Proven körs parallellt med pytest-xdist, och `ARBETARE` ändrar antalet
# arbetare: `make pythonprov ARBETARE=4`, eller 0 för att köra dem i följd (R9 punkt 10).
#
# `make check-dok` är för en ändring som bara rör specs/, docs/ och CLAUDE.md: kravmatrisens grind
# och provet att uppgifts-id:na är unika. CI kör fortfarande allt (R9 punkt 10).
#
# `make rok` kör röktestet mot testmiljöns delade enhet i Drive och jobbet i Cloud Run, i jobbet
# roktest i driftsatt.yml. Det ingår inte i `make check`, och utan DRIVE_TOKEN, DELAD_ENHET,
# MOLN_TOKEN eller GCP_PROJEKT fallerar det (R23 punkt 8, R24 punkt 8 i specs/002-sortering).
#
# `make genrer MAPP=<mapp>` kör genreredigeraren ur klonen, och `make genreprov` kör dess prov. Båda
# använder den låsta miljön i verktyg/genreredigerare/ (R25 punkt 5 och 6).
#
# `make sammanstallning MILJO=test` eller `MILJO=prod` läser körningarnas sammanställning ur Cloud
# Logging på ägarens maskin. En agentsession kör det aldrig (R19 punkt 2 i specs/002-sortering).
#
# `make install` och `make check` kontrollerar först att `python3` först i PATH är Python 3.12
# eller nyare (R9 punkt 9). De kontrollerar också att `tofu` i PATH är OpenTofu 1.13.13 eller
# nyare (R13 punkt 1): `make install` efter paketen och `make check` före infrastrukturens kontroller.
# OpenTofu installeras utanför projektet, med `brew install opentofu`.

NPX := npx --no-install
TIDSGRANS := python3 scripts/tidsgrans.py
PYTESTVERSION := pytest==8.4.2
PYTEST := uv run --no-project --with $(PYTESTVERSION) --with pyyaml==6.0.4 --with pytest-xdist==3.9.0 \
  python -m pytest
RUFF := uv run --no-project --with ruff==0.17.8 ruff
# Den låsta miljön med mutagen och textual (R25 punkt 3).
GENREMILJON := uv run --frozen --project verktyg/genreredigerare
# Filerna som Prettier formaterar och kontrollerar.
PRETTIERFILER := "**/*.{ts,js}" "config/sortering/**/*.json" package.json tsconfig.json \
  .prettierrc.json .dependency-cruiser.cjs

# De totala gränserna i sekunder (R9 punkt 5). De två för OpenTofu gäller per rotmodul
# (R9 punkt 11): GRANS_TOFUINIT för initieringen, som kan hämta providern över nätet, och
# valideringen, och GRANS_TOFUTEST för proven.
GRANS_TEST := 120
GRANS_E2E := 300
GRANS_ROK := 300
GRANS_PYTHONPROV := 180
GRANS_GENREPROV := 120
GRANS_TOFUTEST := 120
GRANS_TOFUINIT := 120

# OpenTofus lägsta version, samma som required_version (`>= ...`) i rotmodulerna och exakt den
# version som CI installerar (R13 punkt 1).
TOFUVERSION := 1.13.13
# Rotmodulerna är katalogerna direkt under infra/ som har .tf-filer. Proven för infra/<modul>
# ligger i tests/infra/<modul> (R13 punkt 7).
INFRAMODULER := $(patsubst %/,%,$(sort $(dir $(wildcard infra/*/*.tf))))
# Den delade cachen för providers. OpenTofu låser den, så parallella sessioner kan dela den
# (R9 punkt 11). Målet infrakontroll skapar katalogen och exporterar variabeln först därefter,
# eftersom varje `tofu` klagar när katalogen saknas.
TF_PLUGIN_CACHE_DIR ?= $(HOME)/.cache/opentofu-providers

# Nivåerna som `make test` kör, med täckningen som LCOV i .tackning/<niva>.lcov (R8).
NIVAER := unit integration
PYTHONPROV ?= ja
# Arbetarna i `make pythonprov`: halva antalet kärnor och minst 2, så att parallella sessioner får
# plats (R9 punkt 10).
ARBETARE ?= $(shell python3 -c 'import os; print(max(2, (os.cpu_count() or 1) // 2))')

.PHONY: pythonversion tofuversion install format formatkontroll konfigurationskontroll typkontroll \
	lint arkitektur test e2e rok sammanstallning infrakontroll pythonlint pythonprov genrer genreprov \
	check check-dok \
	arkitekturgrind tackningsgrind kravmatrisgrind \
	arkitekturmatt tackning kravmatris arkitekturbaslinje tackningsbaslinje kravmatrisbaslinje

pythonversion:  ## python3 först i PATH ska vara Python 3.12 eller nyare (R9 punkt 9)
	@python3 -c 'import sys; sys.exit(sys.version_info < (3, 12))' || { \
	  echo "python3 först i PATH är $$(python3 --version 2>&1), men skripten kräver" \
	    "Python 3.12 eller nyare (R9 punkt 9)." >&2; \
	  exit 1; }

# Versionsraden ska vara `OpenTofu vX.Y.Z`. Den lägsta versionen och den installerade sorteras
# numeriskt per del, och den lägsta ska komma först.
tofuversion:  ## tofu i PATH ska vara OpenTofu 1.13.13 eller nyare (R13 punkt 1)
	@command -v tofu > /dev/null 2>&1 || { \
	  echo "tofu finns inte i PATH, men infrastrukturen kräver OpenTofu $(TOFUVERSION) eller" \
	    "nyare (R13 punkt 1). Installera med: brew install opentofu" >&2; \
	  exit 1; }
	@rad="$$(tofu version | head -n 1)"; version="$${rad#OpenTofu v}"; \
	echo "$$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$$' && \
	  [ "$$(printf '%s\n%s\n' "$(TOFUVERSION)" "$$version" \
	    | sort -t . -k1,1n -k2,2n -k3,3n | head -n 1)" = "$(TOFUVERSION)" ] || { \
	  echo "tofu i PATH är $$rad, men infrastrukturen kräver" \
	    "OpenTofu $(TOFUVERSION) eller nyare (R13 punkt 1)." >&2; \
	  exit 1; }

# OpenTofu kontrolleras efter paketen, så att en saknad tofu inte hindrar npm ci.
install: pythonversion  ## De låsta beroendena ur package-lock.json, och OpenTofus version
	npm ci
	@$(MAKE) --no-print-directory tofuversion

format:  ## Formaterar TypeScript, JavaScript och inställningarna med Prettier, och Python med ruff
	$(NPX) prettier --write $(PRETTIERFILER)
	$(RUFF) format .

formatkontroll:  ## Formateringen, utan att ändra något
	$(NPX) prettier --check $(PRETTIERFILER)

# Före typkontrollen och testerna, så att en felaktig regel syns direkt (R20 punkt 3 i
# specs/002-sortering). Utan src/sortering/ finns ingen kontroll att köra.
konfigurationskontroll:  ## Genrelistan, reglerna och inställningarna i config/sortering/
	@if [ -d src/sortering ]; then node src/ingangar/konfigurationskontroll.ts; \
	else echo "src/sortering/ finns inte, ingen konfiguration att kontrollera."; fi

typkontroll:  ## Den strikta typkontrollen
	$(NPX) tsc --noEmit -p tsconfig.json

lint:  ## ESLint med reglerna som läser typerna, utan varningar
	$(NPX) eslint --max-warnings 0 .

# Reglerna står i .dependency-cruiser.cjs (R8 punkt 8). Utan src/ finns inget att kontrollera.
arkitektur:  ## Lagren, de publicerade modulerna och cyklerna i src/ med dependency-cruiser
	@if [ -d src ]; then $(NPX) depcruise --config .dependency-cruiser.cjs src; \
	else echo "src/ finns inte än, ingen arkitektur att kontrollera."; fi

# $(call vitest_med_tackning,<niva>): Vitest för tests/<niva>/ med täckningen som LCOV i
# .tackning/<niva>.lcov. Vitest skriver en tom LCOV-fil när nivån saknar tester.
vitest_med_tackning = rm -rf .tackning/$(1) && \
  $(NPX) vitest run tests/$(1)/ --passWithNoTests \
    --coverage.enabled --coverage.reportsDirectory=.tackning/$(1) && \
  mv .tackning/$(1)/lcov.info .tackning/$(1).lcov && \
  rm -rf .tackning/$(1)

test:  ## Vitest per nivå med täckningen i .tackning/<niva>.lcov, högst 120 s totalt
	mkdir -p .tackning
	$(TIDSGRANS) $(GRANS_TEST) -- sh -c '$(foreach niva,$(NIVAER),$(call vitest_med_tackning,$(niva)) && ) true'

e2e:  ## Vitest för tests/e2e med täckningen i .tackning/e2e.lcov, högst 300 s totalt
	mkdir -p .tackning
	$(TIDSGRANS) $(GRANS_E2E) -- sh -c '$(call vitest_med_tackning,e2e)'

# Utan täckning: röktestet provar det driftsatta, inte koden i src/. Beviset skrivs i roktest.json.
rok:  ## Röktestet i testmiljön (R23), högst 300 s totalt, ingår inte i check
	$(TIDSGRANS) $(GRANS_ROK) -- $(NPX) vitest run tests/rok/

# Projektet läses ur den lokala infra/ci/<miljö>.tfvars, så att miljön och projektet hör ihop.
# Projektets id skrivs inte ut: kommandot ekas inte, och formatet utelämnar postens logName.
# gcloud läser det senaste dygnet när --freshness inte anges.
sammanstallning: export MILJO := $(MILJO)
sammanstallning:  ## Det senaste dygnets sammanställningar i MILJO=test eller MILJO=prod
	@case "$$MILJO" in \
	  test|prod) ;; \
	  *) echo "Ange miljön med MILJO=test eller MILJO=prod." >&2; exit 1 ;; \
	esac; \
	filen="infra/ci/$$MILJO.tfvars"; \
	[ -f "$$filen" ] || { echo "$$filen saknas, så projektet är okänt." >&2; exit 1; }; \
	projektet="$$(sed -n 's/^[[:space:]]*projekt[[:space:]]*=[[:space:]]*"\([^"]*\)".*/\1/p' "$$filen")"; \
	[ -n "$$projektet" ] || { echo "$$filen saknar ett värde för projekt." >&2; exit 1; }; \
	gcloud logging read \
	  'resource.type="cloud_run_job" AND jsonPayload.logg="sammanstallning"' \
	  --project="$$projektet" --format='yaml(timestamp,jsonPayload)'

# Reglerna, radlängden och formateringens undantag står i ruff.toml (R9 punkt 8).
pythonlint:  ## Lint och formateringen för repots Python-filer med ruff
	$(RUFF) check .
	$(RUFF) format --check .

pythonprov:  ## Hookarnas och skriptens Python-prov, högst 180 s totalt
	$(TIDSGRANS) $(GRANS_PYTHONPROV) -- $(PYTEST) -n $(ARBETARE) -q -p no:cacheprovider tests/unit

genreprov:  ## Genreredigerarens prov i den låsta miljön, högst 120 s totalt (R25 punkt 6)
	$(TIDSGRANS) $(GRANS_GENREPROV) -- $(GENREMILJON) --with $(PYTESTVERSION) \
	  python -m pytest -q -p no:cacheprovider tests/genreredigerare

# Mappen går genom miljön, så att mellanslag och citattecken i namnet fungerar.
genrer: export MAPP := $(MAPP)
genrer:  ## Genreredigeraren ur klonen på låtarna i MAPP=<mapp> (R25 punkt 5)
	@[ -n "$$MAPP" ] || { echo "Ange mappen med låtarna: make genrer MAPP=<mapp>" >&2; exit 1; }; \
	$(GENREMILJON) python verktyg/genreredigerare/genreredigerare.py "$$MAPP"

# Formateringen först, så att en felformaterad fil fäller målet innan något initieras (R13 punkt 7).
# `exec` byter ut skalet mot skriptet. Annars dör skalet av SIGTERM, och make avslutas innan skriptet
# har skrivit ut det som modulerna har hunnit med (R9 punkt 11).
infrakontroll: tofuversion  ## tofu fmt, validate och test för infra/, rotmodulerna samtidigt
	tofu fmt -check -recursive infra tests/infra
	@mkdir -p "$(TF_PLUGIN_CACHE_DIR)"
	TF_PLUGIN_CACHE_DIR="$(TF_PLUGIN_CACHE_DIR)" \
	  exec python3 scripts/infrakontroll.py --grans-init $(GRANS_TOFUINIT) \
	  --grans-test $(GRANS_TOFUTEST) $(INFRAMODULER)

# infrakontroll kontrollerar OpenTofus version först (tofuversion).
check: pythonversion formatkontroll konfigurationskontroll typkontroll lint arkitektur test \
	tackningsgrind kravmatrisgrind arkitekturgrind infrakontroll \
	$(if $(filter ja,$(PYTHONPROV)),pythonlint pythonprov genreprov)

# Provet körs ensamt och därför utan arbetare.
check-dok: pythonversion kravmatrisgrind  ## För ändringar som bara rör specs/, docs/ och CLAUDE.md
	$(TIDSGRANS) $(GRANS_PYTHONPROV) -- $(PYTEST) -q -p no:cacheprovider \
	  tests/unit/test_uppgifter.py::test_uppgifts_id_ar_unika_i_alla_specar

# Grindarna (docs/grindar.md), alla i check (R8 punkt 8, R9 punkt 7). Täckningsgrinden räknar
# aldrig en tom täckning som 100 %, så utan src/ hoppar den över, som arkitekturkontrollen.
arkitekturgrind:  ## Arkitekturmåtten mot config/arkitektur-baslinje.json
	python3 scripts/arkitekturgrind.py

tackningsgrind: test  ## Den totala täckningen mot config/tackning-baslinje.json och kraven
	@if [ -d src ]; then python3 scripts/tackningsgrind.py; \
	else echo "src/ finns inte än, ingen täckning att jämföra."; fi

kravmatrisgrind:  ## Luckorna och avvikelserna i kravmatrisen mot baslinjen
	python3 scripts/kravmatrisgrind.py

# Rapporterna och baslinjerna. En ny baslinje motiveras i PR:en.
arkitekturmatt:
	@python3 scripts/arkitekturmatt.py
tackning:
	@python3 scripts/tackning.py
kravmatris:
	@python3 scripts/kravmatris.py
arkitekturbaslinje:
	python3 scripts/arkitekturmatt.py --skriv-baslinjen
tackningsbaslinje:
	python3 scripts/tackning.py --skriv-baslinjen
kravmatrisbaslinje:
	python3 scripts/kravmatris.py --skriv-baslinjen
