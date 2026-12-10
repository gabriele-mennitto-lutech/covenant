# Roadmap Covenant — a cura dell'agent PM

Ultimo aggiornamento: **2026-12-10** (report [`2026-12-10.md`](2026-12-10.md)). Le milestone GitHub corrispondono agli orizzonti; le issue citate esistono e hanno label di priorità/effort/area. Lente di valutazione di questa edizione: **chi deve integrare il CMDB con altri sistemi**.

## Stato di partenza (baseline 2026-12-10)

- `main@62d01ed`, 5 commit, ultimo del 2026-11-04; nessuna release/tag, nessuna CI, Dependabot disabilitato.
- Build del back-end non riproducibile da clone pulito (#2); 1 CVE raggiungibile da rete (#3); Angular 19 e Node 20 EOL (#8, #7).
- 19 issue aperte, effort stimato 51 giorni/persona (S=0,5 · M=2 · L=7 · XL=15).

## Orizzonte 1 mese — milestone `v1.1.0 — Build riproducibile e hardening` (scadenza 2027-01-15)

**Obiettivo:** poter dimostrare che ogni modifica compila, passa i test esistenti e non introduce CVE high/critical.

| Issue | Prio | Effort | Esito misurabile |
|---|---|---|---|
| #2 `hostsStore.ts` + `.gitignore` | P0 | S | `npm run build --prefix back-end` verde da clone pulito |
| #3 body-parser/express | P0 | S | `npm audit --audit-level=high` senza GHSA-27r3-jxmh-p828 nei due servizi |
| #13 CI GitHub Actions | P1 | M | workflow verde su `main`; 100 % PR con check |
| #14 Dependabot | P1 | S | alert attivi; `dependabot.yml` con 4 ecosistemi |
| #15 licenza / visibilità | P1 | S | decisione D2 applicata; nessun dettaglio interno nei file versionati |
| #7 Node `engines`/`.nvmrc` | P1 | S | `engines` nei 3 `package.json`; README aggiornato |
| #4 allineamento dipendenze runtime | P1 | M | audit prod pulito o eccezioni motivate in `.trivyignore` |
| #5 rimozione `xlsx` | P2 | S | `xlsx` assente dalle `dependencies` |
| #6 `/fe-docs` fuori produzione | P2 | S | 404/401 in produzione |
| #16 governance (CODEOWNERS, template, CHANGELOG) | P2 | S | file presenti; CHANGELOG con `Unreleased` |
| #17 branch protection | P2 | S | 0 commit diretti su `main` dal prossimo report |

**KPI di uscita:** lead time PR mediano misurabile (≥ 2 campioni), 0 P0 aperti, release `v1.1.0` taggata con note (§12 del report).

## Orizzonte 3 mesi — milestone `v1.2.0 — Integrazioni e qualità` (scadenza 2027-03-15)

**Obiettivo:** Covenant diventa integrabile da sistemi esterni e il codice dei servizi è testato e modulare.

| Issue | Prio | Effort | Esito misurabile |
|---|---|---|---|
| #18 service account / API key (FEATURE) | P2 | M | autenticazione `ApiKey` documentata in OpenAPI; test del middleware |
| #19 health/readiness/version (FEATURE) | P2 | S | `/healthz`, `/readyz`, `/api/version` in `docs/API.md`; health check IIS configurabile |
| #20 identificativi esterni + import vCenter (FEATURE) | P2 | L | tabella `host_external_ids`; merge import per external id |
| #9 test automatici back-end/dataservice | P1 | L | `npm test` in CI; copertura ≥ 60 % su `services/`, `utils/`, `hostHelpers` |
| #10 split `dataservice/src/index.ts` | P2 | L | `index.ts` < 200 LOC; OpenAPI runtime invariata |
| #11 split `back-end/src/routes/hosts.ts` | P2 | M | sotto-router; OpenAPI runtime invariata |
| #12 logging coerente | P2 | M | 0 `console.*` nei servizi; logger condiviso |
| backlog | — | — | export API per host/siti/servizi; webhook firmati; diff OpenAPI statica vs runtime in CI; relazioni CI persistite; audit trail per record |

**KPI di uscita:** 3 feature per integratori rilasciate; copertura misurata in CI; 0 file > 800 LOC nei servizi.

## Orizzonte 6 mesi — milestone `v2.0.0 — Piattaforma aggiornata` (scadenza 2027-06-15)

**Obiettivo:** nessun componente EOL nel grafo di produzione, toolchain moderna, processo di release stabile.

| Issue | Prio | Effort | Esito misurabile |
|---|---|---|---|
| #8 epic Angular 19 → 22 + PrimeNG 22 + `@angular/build` + Vitest | P1 | XL (3–4 PR) | `@angular/*` ≥ 22.2.1; 0 advisory Angular; `karma`/`webpack-dev-server` assenti dal lockfile |
| #7 (enforcement) Node 22/24 in produzione | P1 | S | `engine-strict`; VM aggiornate |
| #4 (coda) tar 8 / sqlite3 6 / node-gyp 12+ | P1 | M | 0 advisory install-time residue |
| backlog | — | — | `/api/v1`, idempotency key per import, report qualità dati, snapshot/diff inventario |

**KPI di uscita:** `npm audit --audit-level=high` pulito su tutti e tre i progetti (dev inclusi) o eccezioni con scadenza; ogni release con tag SemVer, CHANGELOG e SBOM allegato.

## Rischi di roadmap

Vedi [`risks.md`](risks.md): R1 (recupero `hostsStore.ts`), R4 (EOL), R5 (processo senza CI/protezione), R7 (capacità del singolo maintainer), R8 (ambiente di test LDAP/IIS assente).

## Regole di aggiornamento

- Il PM aggiorna questo file a ogni esecuzione; le date delle milestone cambiano solo con decisione del proprietario.
- Le feature sono suggerimenti per l'agent FEATURE (`candidate:feature`); il debito per l'agent REFACTOR (`tech-debt`). Le issue `security` P0/P1 hanno precedenza sul mix del dado.
