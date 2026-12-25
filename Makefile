# Projektets gemensamma gränssnitt för kontrollerna (R9, constitution II, III och VII).
#
# `make check` kör formateringen, den strikta typkontrollen, lint, arkitekturkontrollen, testerna,
# täckningsgrinden, kravmatrisens grind, arkitekturgrinden, lint för Python och hookarnas
# Python-prov, i den ordningen. Varje testkommando har en total tidsgräns som
# scripts/tidsgrans.py sätter (R9 punkt 5). Verktygen körs med `npx --no-install`, som aldrig
# hämtar paket: kör `make install` först.
#
# Hookarnas Python-prov och lint för Python körs lokalt men inte i CI-jobbet Projektets
# kontroller, eftersom jobbet Arbetssättets verktyg redan kör dem (R9 punkt 6 och 8):
# `make check PYTHONPROV=nej`.
#
# `make install` och `make check` kontrollerar först att `python3` först i PATH är Python 3.12
# eller nyare (R9 punkt 9).

NPX := npx --no-install
TIDSGRANS := python3 scripts/tidsgrans.py
PYTEST := uv run --no-project --with pytest==8.4.2 --with pyyaml==6.0.4 python -m pytest
RUFF := uv run --no-project --with ruff==0.17.8 ruff

# De totala gränserna i sekunder (R9 punkt 5).
GRANS_TEST := 120
GRANS_E2E := 300
GRANS_PYTHONPROV := 180

# Nivåerna som `make test` kör, med täckningen som LCOV i .tackning/<niva>.lcov (R8).
NIVAER := unit integration
PYTHONPROV ?= ja

.PHONY: pythonversion install format formatkontroll typkontroll lint arkitektur test e2e \
	pythonlint pythonprov check \
	arkitekturgrind tackningsgrind kravmatrisgrind \
	arkitekturmatt tackning kravmatris arkitekturbaslinje tackningsbaslinje kravmatrisbaslinje

pythonversion:  ## python3 först i PATH ska vara Python 3.12 eller nyare (R9 punkt 9)
	@python3 -c 'import sys; sys.exit(sys.version_info < (3, 12))' || { \
	  echo "python3 först i PATH är $$(python3 --version 2>&1), men skripten kräver" \
	    "Python 3.12 eller nyare (R9 punkt 9)." >&2; \
	  exit 1; }

install: pythonversion  ## De låsta beroendena ur package-lock.json
	npm ci

format:  ## Formaterar TypeScript, JavaScript och inställningarna med Prettier, och Python med ruff
	$(NPX) prettier --write "**/*.{ts,js}" package.json tsconfig.json .prettierrc.json .dependency-cruiser.cjs
	$(RUFF) format .

formatkontroll:  ## Formateringen, utan att ändra något
	$(NPX) prettier --check "**/*.{ts,js}" package.json tsconfig.json .prettierrc.json .dependency-cruiser.cjs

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

# Reglerna, radlängden och formateringens undantag står i ruff.toml (R9 punkt 8).
pythonlint:  ## Lint och formateringen för repots Python-filer med ruff
	$(RUFF) check .
	$(RUFF) format --check .

pythonprov:  ## Hookarnas och skriptens Python-prov, högst 180 s totalt
	$(TIDSGRANS) $(GRANS_PYTHONPROV) -- $(PYTEST) -q -p no:cacheprovider tests/unit

check: pythonversion formatkontroll typkontroll lint arkitektur test tackningsgrind \
	kravmatrisgrind arkitekturgrind $(if $(filter ja,$(PYTHONPROV)),pythonlint pythonprov)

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
