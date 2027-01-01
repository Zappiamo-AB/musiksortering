# R27. Dependabot och reglerna för dess PR:er (2027-01-01)

Del av [research för 001-arbetssatt](../research.md).

**Bakgrund**: Dependabot bevakar actions, npm, uv och basbilden, men repot saknade regler för hur
dess PR:er tas om hand (#3). GitHub avvecklar Node.js 20 för actions, och Dependabot föreslog aldrig
bytet eftersom nya huvudversioner var spärrade också för `github-actions`.

**Beslut** (ägarens beslut 2027-01-01):

1. **Reglerna för Dependabots PR:er**:
   - De mergas aldrig automatiskt. Ägaren godkänner varje PR.
   - De obligatoriska kontrollerna är gröna, och en session har läst ändringsloggen och diffen i
     låsfilen, före ägarens ja.
   - Nya huvudversioner av actions, nya versioner av OpenTofus provider och ny basbild granskas
     dessutom manuellt. Agentgranskningen i CI går inte att räkna med för Dependabots PR:er.
   - Säkerhetsuppdateringar tas först och väntar inte sju dagar.
   - Kräver uppdateringen ändringar i koden görs den i en egen PR för en uppgift, och Dependabots
     PR stängs.
2. **Actions på Node.js 24**: alla actions i arbetsflödena kör på Node.js 24, och ett prov från
   projektmallen håller kravet. En action som provet inte känner till är ett fel.

   | Action | Före | Efter |
   |--------|------|-------|
   | `actions/checkout` | v4 | v7.0.1 (2026-07-20) |
   | `astral-sh/setup-uv` | v5 | v10.4.2 (2026-12-03) |
   | `actions/upload-artifact` | v4 | v7.0.2 (2026-10-07) |
   | `actions/download-artifact` | v4 | v8.0.2 (2026-10-07) |

   Ändringsloggarna är lästa för varje huvudversion. Två nya förval märks: `download-artifact` fäller
   steget när kontrollsumman inte stämmer, vilket stoppar driftsättningen, och `setup-uv` rensar inte
   cachen innan den sparas, så den blir större.
3. **Huvudversioner**: Dependabot föreslår också nya huvudversioner av actions. För npm, uv,
   basbilden och OpenTofu är de spärrade och görs i en egen PR för en uppgift.
4. **OpenTofu**: ekosystemet `opentofu` för `infra/ci`, `infra/fakturering` och `infra/sortering`,
   med samma schema, cooldown och spärr som npm. En grupp med mönstret `*` och
   `group-by: dependency-name` samlar de tre katalogerna i en PR, så att de har samma version av
   providern.

**Motivering**: en action körs med arbetsflödets rättigheter och en provider med rätt att ändra
molnet, så en människa läser ändringen först. Utan huvudversioner blir actions kvar på en version
som GitHub slutar stödja, utan att någon PR säger det.

**Invändningar**:

- `agentgranskning.yml` ändras i samma PR som resten (ägarens beslut 2027-01-01), trots regeln i
  `CLAUDE.md` om en egen PR. CI:s granskning kör PR:ens egen version av arbetsflödet och räknas
  därför inte, så PR:en granskas också med `/granska-pr` i en ny session före merge.
- Projektmallen har inte kunnat pröva pushen med deploy-nyckeln i *Bocka av*. Den kontrolleras
  efter mergen, tillsammans med driftsättningen.
- OpenTofu får inga säkerhetsuppdateringar från Dependabot (R13).

Källor, lästa 2027-01-01:

| Vad | Källa |
|-----|-------|
| Cooldown gäller bara versionsuppdateringar. `opentofu` och `github-actions` har bara `default-days` | docs.github.com, *Dependabot options reference* |
| Dependabot uppdaterar också `.terraform.lock.hcl` | docs.github.com, *Dependabot supported ecosystems and repositories* |
| `group-by: dependency-name` ger en PR per beroende över alla kataloger i stället för en per katalog | docs.github.com, *Dependabot options reference*, `group-by` |
| Node.js 20 avvecklas | github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners |
| SHA, datum och `runs.using` för versionerna i punkt 2 | GitHubs API för respektive repo |
| Samma höjning i projektmallen | Zappiamo-AB/projektmall#75 och #77 |

**Alternativ som övervägdes**:

- **Automatisk merge när CI är grön**: ett kapat paket kan ha gröna kontroller.
- **Huvudversioner av actions för hand**: så var det, och ingen märkte att v4 blev gammal förrän
  GitHub varnade.
