# Covenant — contesto tecnico per gli agent (a cura di REFACTOR)

Ultimo aggiornamento: **2026-12-10** (prima stesura). Fonte: lettura integrale di README, `docs/API.md`,
`docs/openapi-*.yaml`, `.agents/rules/*`, `.github/instructions/*`, codice dei tre servizi e `package.json`.
Questo file è di proprietà dell'agent REFACTOR; PM e FEATURE lo leggono soltanto.

## 1. Scopo, ruoli, stack

- **Scopo:** CMDB interno del reparto **SOC Infrastruttura** per i server **Windows** (10/11, Server 2016/2019/2022/2025):
  inventario host, siti esposti (VIP/TLS), servizi applicativi, tracciamento CVE da ITSM con arricchimento cve-search/CIRCL,
  template di mailing, activity log e notifiche SSE. È il "mirror" Windows del progetto Mothership; non sostituisce l'ITSM.
- **Ruoli applicativi:** `admin` (lettura + scrittura) e `readonly` (sola lettura). L'autorizzazione è centralizzata in
  `back-end/src/middleware/auth.ts`: ogni metodo mutante (`POST/PUT/PATCH/DELETE`) richiede `admin`, eccetto `/auth/logout`.
  Identità da LDAP/AD (gruppi `LDAP_GROUP_ADMIN`/`LDAP_GROUP_READONLY`) e/o account locali da variabili d'ambiente
  (`AUTH_MODE` = `local` | `ldap` | `hybrid`, default `hybrid`).
- **Stack ({STACK}):**

| Livello | Tecnologia | Note |
|---|---|---|
| Front-end | Angular 19.2 standalone components, PrimeNG 19, axios 1.19, rxjs 7.8, TypeScript 5.7, karma/jasmine | Angular 19 è **EOL** (supportate ^21 LTS e ^22) |
| Gateway/API | Node.js (README: «20+»; Node 20 è EOL), Express **5.2**, TypeScript 5.9, axios 1.18, helmet 8, express-rate-limit 8, ldapts 8, winston 3, swagger-jsdoc 6 | nessuna suite di test prima del 2026-12-10 |
| Dataservice | Node.js, Express **4.22**, TypeScript 5.9, sqlite3 5.1 + `sqlite` 5 (promise wrapper), helmet, express-rate-limit, winston, swagger-jsdoc | nessuna suite di test prima del 2026-12-10 |
| Persistenza | SQLite file `data/inv.db` (`DB_PATH`), `journal_mode=WAL`, `busy_timeout=5000` | un solo writer; transazioni serializzate in `runInTransaction` |
| Deploy | VM Windows su vCenter; IIS serve `dist/angular-app/browser` e fa reverse proxy `/api` → `:9991`; dataservice `:9992` solo rete interna | nessun Dockerfile/CI |

## 2. Modello dati (SQLite, snake_case)

Schema creato/migrato all'avvio da `dataservice/src/db.ts` (`initDb`): migrazioni idempotenti e transazionali,
nessuna conversione automatica degli OS. `PRAGMA foreign_keys` **non** è attivato: la sola FK dichiarata
(`cve_motivo_history.cve_ref → cves.id ON DELETE CASCADE`) è gestita manualmente (`cves.ts:813`).

### 2.1 Tipi di CI (Configuration Item)

| Tabella | Chiave | Attributi principali | Vincoli / note |
|---|---|---|---|
| `hosts` | `id` INTEGER PK AUTOINCREMENT (surrogata) | `hostname`, `ambiente`, `servizio`, `applicazione`, `riferimento`, `riferimentoEs`, `company`, `appliance` (0/1), `zona`, `locazione`, `os`, `os_major`, `os_minor`, `manutenzione`, `nodo`, `note`, `pianificazione`, `verContView`, `rfc`, `status`, `fixed`, `fixable` (0/1), `divisione`, `manual_overrides` (JSON array delle colonne modificate a mano), rete inventariale `ipfe`, `ipmgt`, `ipfe2al`, `vlfe`, `vlmgt`, `vlfe2al` | indice `idx_hosts_hostname_ambiente` (NOCASE); **unicità parziale** `ux_hosts_active_hostname_ambiente` solo per host attivi (`ambiente` senza `dismess`/`spent`, vedi `ACTIVE_HOST_SQL`); violazioni → `409`. In DB `os` contiene la famiglia (`Windows`, `Windows Server`), la versione in `os_major`/`os_minor`; le API ricompongono `Windows Server 2022` (`sanitizeOS`). |
| `sites` | `id` | `url_aliases`, `ip_reali`, `host_reali` (CSV di hostname), `servizio`, `nome_vip`, `porta`, `note`, `ambiente`, `tls_config` | nessun vincolo di unicità; import con chiave naturale `url_aliases+ambiente+servizio` |
| `services` | `id` | `servizio`, `knowledge`, `stato` | gli host associati sono calcolati con `hosts.servizio = services.servizio` (join testuale, non FK) |
| `cves` | `id`; `problem_id` univoco logico (upsert import) | colonne Excel/ITSM: `problem_id`, `data_ultima_modifica`, `data_inoltro`, `cve_id`, `prodotto`, `vendor`, `stato_ticket`, `note`, `errata`, `score`, legacy `riferimenti`, `cve_origin`, `asset_impattati`; workflow: `stato` (`IN_ANALISI`/`ARCHIVIATA`), `motivo_attesa`, `esito`, `impattato`, `flagged`, `ultima_revisione`, `data_archiviazione`, `created_at`, `updated_at` | whitelist `CVE_WRITABLE_COLUMNS`, sort whitelist, `pageSize ≤ 1000`; indici su `cve_id`, `stato` |
| `cve_motivo_history` | `id` | `cve_ref`, `motivo_attesa`, `data_cambio`, `utente` (da header `X-Actor`), `created_at` | storico per CI, una riga per cambio motivo |
| `mail_templates` | `id` | `title`, `description`, `subject`, `recipients`, `content` | contenuto markdown reso nel front-end via sanitizer Angular |
| `settings` | `key` | `value` | solo `items_per_page`, `theme` (`SETTING_KEYS`) |
| `activity_logs` | `id` | `username`, `action` (`LOGIN`, `LOGOUT`, `CREATE`, `UPDATE`, `DELETE`, `IMPORT`, …), `target_type` (`HOST`, `SITE`, `SERVICE`, `CVE`, `SYSTEM`, …), `target_id` (testo), `details` (JSON), `timestamp` | **audit trail** globale, scritto dal gateway via `POST /data/logs` (`utils/logger.ts`) |

### 2.2 Relazioni

- Non esistono FK tra CI: le relazioni sono **testuali/euristiche** e calcolate a richiesta da
  `back-end/src/services/crossSource.ts` (`CrossSourceService`) su una proiezione completa fornita da
  `GET /data/cross-source` (host, servizi, siti, CVE). Relazioni: host↔servizio (`servizio` dichiarato, nome
  nell'`applicazione`), sito↔host (`host_reali`, hostname/FQDN, IP), CVE↔host/servizio/sito (`asset_impattati`,
  versione Windows citata, prodotti citati). Confidenza `direct`/`potential`; le CVE sono sempre `potential`.
- Il grafo non è persistito: ogni richiesta `GET /api/cross-source/:type/:id` ricarica l'intero dataset dal
  dataservice e ricalcola (vedi debito tecnico nel report settimanale).

### 2.3 Storico e audit

- Storico per record: solo `cve_motivo_history`. Per host/siti/servizi non esiste history: `manual_overrides` registra
  *quali* colonne sono state modificate a mano (per proteggerle dagli import), non i valori precedenti.
- Audit: `activity_logs` con attore = `req.user.username` del gateway; verso il dataservice l'attore viaggia
  nell'header `X-Actor` solo per le scritture CVE (`routes/cves.ts:actorHeaders`). Il dataservice **non autentica**
  il chiamante: la fiducia è interamente di rete (CORS + Helmet non proteggono chiamate server-to-server).
- Notifiche: `services/notificationBroadcast.ts` tiene in memoria le ultime 200 notifiche e i client SSE (una
  `Response` per token).

## 3. Flussi principali

1. **Login:** `POST /api/auth/login` → `authenticateUser` (`auth/sessionStore.ts`): `local` → confronto con password da env;
   `ldap`/`hybrid` → `authenticateLdapUser` (`auth/ldapAuth.ts`: bind con più candidati UPN/NetBIOS, ricerca `memberOf`,
   ruolo dai gruppi) con fallback locale solo in `hybrid`. Sessione in memoria (`Map` token→utente, TTL `AUTH_TOKEN_TTL_MS`,
   default 8 h); token `Bearer` in header o, per EventSource, `?token=` su GET.
2. **Lettura inventario:** `GET /api/hosts` filtra/pagina **in memoria** la cache `hosts` (`back-end/src/data/hostsStore.ts`,
   caricata da `GET /data/hosts` all'avvio e dopo ogni scrittura); siti e servizi hanno cache analoghe nei rispettivi router.
   Il file `hostsStore.ts` **non è nel repository** (ignorato da `data/` in `.gitignore`): il back-end non compila da clone
   pulito (issue #2).
3. **Scrittura CI:** gateway valida/mappa (`pickWritableHostFields`, `mapFrontendSitePayload`) → dataservice esegue SQL
   parametrizzato (transazione + rollback per bulk/import) → gateway aggiorna cache, scrive `activity_logs`, emette SSE.
4. **Import massivo:** CSV/JSON (`utils/csvImport.ts`, max 10 MB / 20 000 righe) → `POST /data/*/import` (merge con
   priorità al DB, savepoint per riga, coda seriale `enqueueImport`). CVE: `services/cveImport.ts` → `POST /data/cves/import`
   (upsert per `problem_id`).
5. **CVE esterne:** `GET /api/external/cve-search/:cveId` → `services/cveSearch.ts` (`fetchCveDetails`, normalizzazione
   formato CVE JSON 5 o legacy) → anche usato da `services/cveEnrich.ts` per completare vendor/prodotto/score.
6. **Cross source:** vedi §2.2; filtri/paginazione lato gateway (max 100 per pagina).

## 4. Mappa dei moduli

```
angular-app/src/app/
  app.routes.ts (route protette da authGuard), app.config.ts (PrimeNG preset Azure)
  services/   auth.service.ts (token in localStorage, interceptor 401), backend.service.ts (tutte le chiamate /api via axios),
              notification.service.ts (SSE), table-config.service.ts, table-state.service.ts
  components/ dashboard, hosts, fixes, machine (dettaglio host), sites(+site-card), services, cve-analysis, mailing,
              settings, login, header, sidebar, mainpage, shared-table, global-filters, filter-item, search-field,
              import-dialog, cross-source, toast, bigcard, smartcard, monitoring (+wip: NON instradati, codice morto)
back-end/src/
  index.ts (helmet, cors, bodyParser, rate limit 1500/15min, authMiddleware su /api, swagger, /fe-docs statico)
  middleware/auth.ts · auth/sessionStore.ts · auth/ldapAuth.ts · types/express.d.ts (req.user, req.authToken)
  routes/ auth, hosts (1198 LOC), sites, services, cves, crossSource, external (cve-search), mailing, settings, logs, notifications
  services/ crossSource, cveSearch, cveImport, cveExport, cveEnrich, notificationBroadcast
  utils/ csvImport, logger (activity log → dataservice), syslogger (winston), windows (famiglie OS), defaults
  data/hostsStore.ts (MANCANTE nel repo)
dataservice/src/
  index.ts (1462 LOC: bootstrap + rotte hosts/sites/services/settings/logs/mail_templates) · db.ts (schema, migrazioni,
  runInTransaction, hostProjection) · hostHelpers.ts · cves.ts · imports.ts · crossSource.ts · cveUtils.ts · swagger.ts
  normalize_db.ts, import_services.js, test_api.js (script one-shot da spostare in tools/ o local_utils/)
docs/ API.md, openapi-backend.yaml, openapi-dataservice.yaml · docs/ai/{pm,weekly,dice,context.md}
```

## 5. Comandi ({COMANDI}) — verificati il 2026-12-10 su Linux/Node 26.13

| Progetto | Install | Build | Test | Avvio dev | Note |
|---|---|---|---|---|---|
| `dataservice` | `npm ci --include=dev` | `npm run build` (`tsc`) ✅ | `npm test` → assente su `main` al 2026-12-10; introdotto dalla PR #27 (12 test) | `npm run dev` (nodemon + ts-node) | sqlite3 scarica il binario precompilato (`napi-v6`) |
| `back-end` | `npm ci --include=dev` | `npm run build` ❌ (`TS2307 ./data/hostsStore`) | `npm test` → assente su `main` al 2026-12-10; introdotto dalle PR #23/#25/#26 (47 test) | `npm run dev` | compila solo con il file mancante; per verifiche locali usare uno stub **non committato** in `src/data/hostsStore.ts` |
| `angular-app` | `npm ci --include=dev` | `npm run build` (`ng build`, production, ~12 s) ✅ | `CHROME_BIN=<chrome> npx ng test --watch=false --browsers=ChromeHeadless` → 38 test, **2 falliscono già su `main`** (`machine.component.spec.ts:255`, larghezza dipendente dai font: Segoe UI assente su Linux); come root serve un wrapper con `--no-sandbox` | `npm start` (proxy `/api` → 9991) | Node 26 non è nella matrice ufficiale di Angular 19 (warning, build ok) |
| root | — | — | — | — | nessun lint configurato (niente eslint/prettier); SonarQube solo `sonar-project.properties` |

Test runner adottato per i servizi Node (zero dipendenze nuove): `node --require ts-node/register --test "src/**/*.test.ts"`
(verificato funzionante con ts-node 10.9.2 su Node 26).

## 6. Vincoli e convenzioni che ogni agent deve rispettare

- Back-end non accede mai a SQLite; dataservice non espone mai il DB al browser; front-end chiama solo `/api`.
- Rotte Express per macro-categoria (`routes/hosts.ts`, `sites.ts`, `external.ts` solo integrazioni esterne).
- Ogni scrittura: validazione al confine, whitelist di colonne, transazione con rollback, activity log, notifica SSE.
- Script temporanei in `local_utils/` (ignorata); binari locali Node/Git sotto `node/`, `bin/` quando presenti.
- Documentazione: aggiornare README del servizio, `docs/API.md`, OpenAPI e Compodoc quando cambia un contratto.
