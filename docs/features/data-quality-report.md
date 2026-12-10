# Feature: Report «Qualità dati» (data quality report)

- **Stato:** implementata, in revisione (agent FEATURE, 2026-12-10) · **Branch:** `ai/feature/2026-12-10-data-quality-report` · **PR:** #41 · **Follow-up:** #42, #43, #44
- **Dado:** seme `684603086` — persona **auditor**, area **qualità dei dati**, vincolo **massimo 300 righe nette di codice**
  (file sorgente `.ts/.html/.css` di produzione; test, documentazione e OpenAPI esclusi), pesi 2/3/2/1/3.
  **Esito del vincolo:** 289 righe nette di codice (righe non vuote e non di solo commento, definizione standard di LOC);
  371 righe nette grezze con `git diff --numstat` (50 di commenti/JSDoc/annotazioni OpenAPI e 34 vuote). Per restare nel
  budget il perimetro della prima versione è stato ridotto rispetto alla bozza iniziale (vedi §7: `maxItems`, controllo CVE, `sito_senza_host`).
- **Feature flag:** back-end `FEATURE_DATA_QUALITY` (default attivo; `false`/`0`/`off` → le API rispondono 404);
  front-end `FEATURE_FLAGS.dataQuality` in `angular-app/src/app/features.ts` (default `true`; `false` → nessuna voce di menu e nessuna route).
  Con entrambi disattivati il comportamento dell'applicazione è identico a prima.

## 1. User story e criteri di accettazione

> Come **auditor** (tipicamente utente `readonly`), voglio un report dei controlli di qualità dell'inventario — con la
> definizione esatta di ogni regola, il numero e l'elenco dei record non conformi — ed esportarlo in CSV, così da avere
> un'evidenza verificabile della completezza e coerenza del CMDB senza campionare le schede a mano.

| # | Given | When | Then |
|---|---|---|---|
| AC1 | utente autenticato (admin **o readonly**) | apre «Qualità dati» dal menu | vede il perimetro (host attivi/totali, servizi, siti), l'indice di conformità %, i totali dei rilievi per gravità e l'elenco dei controlli con conteggio, gravità e definizione della regola |
| AC2 | un controllo con rilievi | lo espande (click, Invio o Spazio) | vede i record non conformi (elemento, contesto, dettaglio) con link alla scheda: host → `/machine/:id`, servizio → `/services?serviceId=`, sito → `/sites?siteId=`; oltre i primi 100 record compare «mostrati N di M» |
| AC3 | inventario senza rilievi | apre il report | conformità 100 %, 0 rilievi, badge verde «nessun rilievo» su ogni controllo e «Nessun rilievo.» espandendolo |
| AC4 | il report è caricato | clicca «Esporta CSV» | scarica `qualita-dati-YYYY-MM-DD.csv` (UTF-8 con BOM, separatore `;`) con una riga per rilievo: `Controllo;Gravità;Tipo;Id;Elemento;Contesto;Dettaglio`; le celle che iniziano con `= + - @` sono protette (`'`); il CSV contiene **tutti** i rilievi, non solo quelli mostrati |
| AC5 | dataservice irraggiungibile | apre il report | l'API risponde `502 { error }`, la pagina mostra un messaggio d'errore (`role="alert"`) e un pulsante «Riprova»; nessun dettaglio interno esposto |
| AC6 | `FEATURE_DATA_QUALITY=false` sul back-end | chiama `GET /api/quality` | `404 { error: 'Data quality report is disabled' }` e la pagina mostra «Funzione disattivata» |
| AC7 | `FEATURE_FLAGS.dataQuality = false` nel front-end | naviga l'app | nessuna voce «Qualità dati» nel menu; `/data-quality` reindirizza alla dashboard come ogni route sconosciuta |
| AC8 | richiesta senza token o con token non valido | chiama `GET /api/quality` o `/api/quality/export` | `401` (middleware esistente) |
| AC9 | un controllo con più di 100 record non conformi | chiama `GET /api/quality` | `items` contiene i primi 100, `count` resta completo e `truncated` è `true`; il CSV li contiene tutti |
| AC10 | host con `ambiente` contenente `dismess`/`spent` | genera il report | non concorrono ai controlli di completezza/coerenza degli host attivi, ma sono riconosciuti dal controllo «sito con host dismesso» |
| AC11 | due host attivi con hostname uguale a meno di maiuscole/spazi (`SRV-010` / `srv-010 `) | genera il report | rilievo «hostname duplicato» per entrambi |
| AC12 | 20 000 host, 500 servizi, 2 000 siti sintetici | genera il report | completa in meno di 2 secondi (test automatico) e il payload JSON resta limitato a 100 record per controllo |

## 2. Controlli (regole) — definizioni verificabili

«Attivo» = host il cui `ambiente` non contiene `dismess` né `spent` (stessa definizione dell'indice univoco del DB).

| ID | Titolo | Gravità | Tipo | Definizione |
|---|---|---|---|---|
| `host_senza_hostname` | Host senza hostname | alta | host | host attivo con `hostname` vuoto (non concorre al controllo dei duplicati) |
| `host_senza_servizio` | Host senza servizio | alta | host | host attivo con `servizio` vuoto |
| `host_senza_riferimento` | Host senza riferimento (owner) | alta | host | host attivo con `riferimento` vuoto |
| `host_os_non_classificato` | OS fuori perimetro o non normalizzato | alta | host | host attivo **non appliance** il cui `os` non è riconosciuto come `Windows` o `Windows Server` (stessa funzione `windowsFamily` dei filtri) |
| `host_hostname_duplicato` | Hostname duplicato tra host attivi | alta | host | più host attivi con lo stesso `hostname` (confronto senza maiuscole/spazi), anche in ambienti diversi |
| `host_senza_applicazione` | Host senza applicazione | media | host | host attivo con `applicazione` vuota |
| `host_senza_locazione` | Host senza locazione | media | host | host attivo con `locazione` vuota |
| `host_senza_manutenzione` | Host senza manutenzione | media | host | host attivo con `manutenzione` vuota |
| `host_servizio_non_censito` | Servizio non censito | media | host | host attivo con `servizio` valorizzato ma assente dalla tabella `services` (confronto senza maiuscole/spazi) |
| `host_ip_duplicato` | IP condiviso tra host attivi | media | host | stesso indirizzo in `ipfe`/`ipmgt`/`ipfe2al` su più host attivi |
| `host_ip_non_valido` | IP non valido | bassa | host | valore in `ipfe`/`ipmgt`/`ipfe2al` (anche liste separate da `,` `;` spazio) che non è un IPv4/IPv6 valido (`net.isIP`) |
| `servizio_senza_host` | Servizio senza host attivi | bassa | servizio | servizio censito a cui non è associato alcun host attivo |
| `sito_host_non_censito` | Sito con host non censito | alta | sito | hostname in `host_reali` assente dall'inventario (anche tra i dismessi) |
| `sito_host_dismesso` | Sito con host dismesso | media | sito | hostname in `host_reali` presente solo come host dismesso/spento |

I controlli sono restituiti ordinati per gravità (alta → bassa) e, a parità, per numero di rilievi decrescente. Un host che compare
in più controlli conta una sola volta nell'indice di conformità; un host con lo stesso IP in due campi non è un «IP condiviso».

**Indice di conformità** = host attivi che non compaiono in alcun controllo di tipo host con gravità alta o media / host attivi × 100.

## 3. UX

- **Accesso:** voce di menu «Qualità dati» (sidebar, dopo CVE Analysis), route `/data-quality` protetta da `authGuard`, visibile anche agli utenti readonly.
- **Flusso:** apertura → caricamento («Analisi dell'inventario in corso…») → riepilogo (4 card: Conformità, Rilievi alta/media/bassa; perimetro e data di generazione nell'intestazione dell'elenco) → elenco controlli ordinati per gravità e conteggio; ogni controllo è un `<details>` nativo con `<summary>` (badge gravità con testo, titolo, conteggio, definizione, chevron); espandendolo compare la tabella dei record con link alla scheda. In alto: «Aggiorna» (ricarica) ed «Esporta CSV» (disabilitato finché il report non è caricato).
- **Stato vuoto:** conformità 100 % in verde, badge «nessun rilievo» su ogni controllo e «Nessun rilievo.» espandendolo.
- **Errore:** riquadro `role="alert"` con messaggio e pulsante «Riprova»; caso 404 → «Funzione disattivata dall'amministratore».
- **Accessibilità:** navigazione da tastiera garantita dagli elementi nativi (`details/summary`, `button`, `a`); gravità espressa con testo e colore (`status-badge` esistente); intestazioni di tabella `th`; `aria-live="polite"` sul riepilogo; nessuna icona come unico veicolo di significato (le icone Font Awesome potrebbero non caricarsi, vedi issue #35).
- **Componenti riusati:** `app-mainpage` (titolo + azioni), classi globali `.card`, `.card-title`, `.card-value`, `.summary-cards`, `.status-badge`, `.table-container`; stile Azure/Fluent esistente.

### Screenshot (dati di prova con difetti intenzionali)

| Prima (menu senza la voce) | Dopo: report | Dopo: controlli espansi con deep link |
|---|---|---|
| ![Prima](img/data-quality/before-sidebar.png) | ![Report Qualità dati](img/data-quality/after-report.png) | ![Controlli espansi](img/data-quality/after-expanded.png) |

## 4. Design tecnico

### 4.1 Back-end (API gateway)
- `back-end/src/services/dataQuality.ts` — **motore puro, senza I/O**:
  - `Rule { id; title; severity; type; description; run(ctx: QualityContext): QualityItem[] }`, con le factory `rule(...)`, `missingField(...)` e `perEntity(...)` per le regole ripetitive; `QUALITY_RULES` è l'elenco ordinato.
  - `class QualityContext` (costruito una volta per report): host attivi, mappe per hostname e IP, insiemi dei servizi censiti/usati, `splitList`, `isActiveHost`.
  - `buildQualityReport(input, maxItems = 100): QualityReport` — esegue le regole, tronca gli `items` a `maxItems`, calcola riepilogo e indice di conformità (il CSV usa `Infinity`).
  - `buildQualityCsv(report): string` — CSV completo (riusa `csvCell` di `services/cveExport.ts`).
- `back-end/src/routes/quality.ts` — solo contratto HTTP: `isDataQualityEnabled()`, `loadQualityInput()` (3 chiamate parallele al dataservice con timeout 15 s), `withInput()` (502 uniforme), `GET /` e `GET /export`.
- `back-end/src/index.ts`: `app.use('/api/quality', qualityRouter)` dopo `authMiddleware` (riga 53): nessuna modifica al middleware.

### 4.2 Endpoint
| Metodo | Path | Query | Risposte |
|---|---|---|---|
| GET | `/api/quality` | — | `200 QualityReport` (primi 100 record per controllo); `401`; `404` flag disattivo; `502` dataservice non disponibile |
| GET | `/api/quality/export` | — | `200 text/csv; charset=utf-8` (`Content-Disposition: attachment; filename="qualita-dati-YYYY-MM-DD.csv"`); `401`; `404`; `502` |

`QualityReport`: `{ generatedAt, scope: { hosts, activeHosts, services, sites }, summary: { alta, media, bassa, total, compliantHosts, compliancePercent }, checks: QualityCheck[] }`;
`QualityCheck`: `{ id, title, severity, type, description, count, items: QualityItem[], truncated }`;
`QualityItem`: `{ id, label, context, detail }`.

### 4.3 Dati, query, prestazioni
- Nessuna modifica allo schema, nessuna migrazione. Lettura fresca a ogni richiesta da `GET /data/hosts`, `GET /data/services`, `GET /data/sites`.
- Complessità lineare con mappe (`Map`/`Set`) per hostname, IP e servizi: nessuna query N+1, nessun ciclo quadratico. Payload limitato a 100 record per controllo; il CSV contiene tutti i rilievi.

### 4.4 Front-end (Angular)
- `angular-app/src/app/features.ts` — `FEATURE_FLAGS`.
- `components/data-quality/data-quality.component.{ts,html,css}` — pagina; stato `loading | ready | error | disabled`; `link(check, item)` costruisce il deep link (nessun link se il tipo non è noto al front-end).
- `services/backend.service.ts` — tipi `QualityReport`/`QualityCheck`, `getQualityReport()`, `exportQualityCsv()`; gli helper `downloadCsv()` e `saveBlob()` sono condivisi con l'export CSV di CVE Analysis (che prima aveva una copia privata di `saveBlob`).
- `app.routes.ts` — route condizionata dal flag; `components/sidebar/*` — voce di menu condizionata dal flag.

### 4.5 Permessi
GET per tutti gli autenticati (`admin` e `readonly`): il middleware limita agli admin solo i metodi mutanti. Nessuna azione di scrittura.

### 4.6 File modificati/creati (per la prenotazione)
Nuovi: `back-end/src/services/dataQuality.ts`, `back-end/src/services/dataQuality.test.ts`, `back-end/src/routes/quality.ts`, `back-end/src/routes/quality.test.ts`, `angular-app/src/app/features.ts`, `angular-app/src/app/components/data-quality/data-quality.component.{ts,html,css,spec.ts}`, `docs/features/data-quality-report.md`, `docs/ai/features/{backlog,history}.md`, `docs/ai/dice/feature.md`, `CHANGELOG.md`.
Modificati: `back-end/src/index.ts`, `back-end/package.json` e `back-end/tsconfig.json` (solo script `test`/esclusione `*.test.ts`, **hunk identico** a quello delle PR #23/#25/#26), `angular-app/src/app/services/backend.service.ts`, `angular-app/src/app/components/cve-analysis/cve-analysis.component.ts` (usa `backend.saveBlob`), `angular-app/src/app/app.routes.ts`, `angular-app/src/app/components/sidebar/sidebar.component.{ts,html}`, `docs/API.md` (righe nuove in fondo alla tabella back-end), `docs/openapi-backend.yaml`, `README.md` (elenco funzionalità), `angular-app/README.md`, `back-end/README.md` (aggiornamenti recenti).

## 5. Sicurezza
- **Autorizzazione:** `authMiddleware` esistente (401 senza sessione); nessun IDOR: il report è aggregato e i link puntano a pagine che applicano già i propri controlli.
- **Input:** nessun parametro; nessun input utente raggiunge query o filesystem.
- **Output:** JSON e CSV costruiti dal server; nel CSV `csvCell` neutralizza formule (`= + - @ \t \r`) e caratteri speciali; nel front-end solo interpolazione Angular (nessun `innerHTML`).
- **Errori e log:** `502` con messaggio fisso; nei log solo `error.message` (nessun payload, nessun token).
- **Rate limit:** il limiter esistente su `/api`; il report esegue 3 letture interne, nessuna scrittura.
- **Mass assignment:** non applicabile (sola lettura).

## 6. Piano di test
- **Unit (back-end, `node:test`)** — `dataQuality.test.ts` (12 test): una regola per volta con fixture minime (AC1–AC3, AC10, AC11), indice di conformità e ordinamento, troncamento, CSV (intestazioni, BOM, protezione formule — AC4), prestazioni con 20 000 host / 500 servizi / 2 000 siti sintetici < 2 s (AC12).
- **Integrazione (back-end)** — `quality.test.ts` (4 test) con dataservice finto in-process: `200` JSON con 100 record per controllo e conteggio completo (AC1, AC9), `200` CSV completo con header/filename (AC4), `404` con flag disattivo (AC6), `502` con dataservice fermo (AC5). AC8 è garantito dal middleware esistente (`app.use('/api', authMiddleware)` precede il mount) e verificato a mano (`curl` senza token → 401).
- **Front-end (karma)** — `data-quality.component.spec.ts` (6 test): stati ready/error/disabled, deep link per tipo, «mostrati N di M», export tramite helper condivisi e toast d'errore, pulsante export disabilitato senza report (AC2, AC4, AC5, AC6); route e menu con flag (AC7).
- **End-to-end manuale** con Playwright sull'app avviata (dati di prova con difetti intenzionali): login readonly, voce di menu, report (13 controlli e 28 rilievi con i dati di prova, conformità 69,4 %; il 14º controllo «Host senza hostname» è stato aggiunto dopo), espansione da tastiera (Invio), deep link `SRV-010` → `/machine/42`, download `qualita-dati-2026-12-10.csv`; screenshot nella PR.

## 7. Rollout, rollback, follow-up
- Rilascio dietro flag (default attivo); rollback = `FEATURE_DATA_QUALITY=false` (immediato) o revert della PR; nessuna migrazione.
- **Rimandato per rispettare il vincolo delle 300 righe** (prima versione solida): parametro `maxItems` dell'API (oggi fisso a 100, il CSV è comunque completo); controllo «CVE in analisi senza score o vendor» (oggi coperto dal pulsante «Completa da cve-search» in CVE Analysis); controllo «Sito senza host né IP reali».
- Follow-up proposti: pulsanti «Anomalie» nei filtri Hosts (backlog #5), indice di completezza per host (#4), regole configurabili per ambiente, andamento nel tempo (#9), «Lettera all'auditor» (#7).
