# Backlog idee — agent FEATURE

Idee generate dalle estrazioni settimanali e **non scelte** (o rimandate), con punteggio e motivazione. Le idee
realizzate sono in [`history.md`](history.md). Prima di proporre una nuova idea, controllare qui e in history.

Formula del punteggio: `valore×Pv + fattibilità×Pf + rischio×Pr + riuso×Pri + sicurezza×3` (ogni criterio 1–5; per
rischio e sicurezza 5 = rischio/impatto minimo). Bonus +1 se presente nello sprint del PM; −1 se tocca file già
prenotati o già modificati da PR aperte di altri agent.

---

## Sessione 2026-12-10 — persona **auditor**, area **qualità dei dati**, vincolo **max 300 righe nette**, pesi 2/3/2/1/3 (max 55)

Contesto: nessun report precedente; sprint del PM (PR #21, non ancora su `main`) con candidati FEATURE #18, #19, #20;
PR aperte di REFACTOR (#23–#27, #39) che toccano `back-end/src/routes/*`, `middleware/auth.ts`, `dataservice/src/index.ts`,
`imports.ts`, `app.routes.spec.ts`, README e `docs/API.md`.

### Le 15 idee

| # | Idea | Problema | Persona | Moduli | Note |
|---|---|---|---|---|---|
| 1 | **Report «Qualità dati»** con controlli definiti, conteggi, elenco dei record non conformi, export CSV | L'inventario non dice quanto è completo/coerente; l'auditor deve campionare a mano | auditor / qualità | back-end `services/dataQuality.ts` + `routes/quality.ts`, FE `components/data-quality`, route, sidebar | **SCELTA** (vedi history) |
| 2 | Activity log con filtri (utente, azione, tipo, periodo) ed export CSV | Il feed in Settings mostra le ultime 100 righe senza filtri né evidenza esportabile | auditor | `routes/logs.ts`, dataservice `GET /data/logs`, `settings.component` | tocca `dataservice/src/index.ts` (PR #27) |
| 3 | Storico modifiche nel dettaglio host (voci di activity log per quell'host) | «Chi ha cambiato questa macchina?» richiede di scorrere il feed globale | auditor | `routes/logs.ts` (filtro target), dataservice logs, `machine.component` | `target_id` è l'hostname, non l'id: ambiguo con gli omonimi |
| 4 | Indice di completezza per host (badge % + tooltip dei campi mancanti) in tabella e dettaglio | Non si vede a colpo d'occhio quali schede sono incomplete | qualità | `shared-table`, `machine.component` (solo frontend) | buon quick win futuro |
| 5 | Pulsanti «Anomalie» nei filtri globali di Hosts (riuso dei preset back-end `no_serv`, `no_app`, `no_maint`, `no_loc`, `osFamily=other`) | I preset esistono nell'API ma non sono raggiungibili dalla UI | qualità | `global-filters`, `hosts.component` | riusa endpoint esistente; ~40 righe |
| 6 | Snapshot firmato dell'inventario (CSV + SHA-256 + timestamp) e verifica «è cambiato qualcosa da allora?» | L'auditor non ha un'evidenza immutabile dello stato a una data | auditor | nuova rotta back-end, pulsante FE | **fuori dagli schemi** |
| 7 | «Lettera all'auditor»: documento testuale scaricabile con perimetro, controlli, ultimi import, utenti attivi 30 gg | Le verifiche ISO 27001 (A.8.1) richiedono una sintesi che oggi va scritta a mano | auditor | back-end (stats + qualità + logs), FE | **fuori dagli schemi**; dipende da #1 |
| 8 | Definizioni tracciabili: ogni contatore della dashboard spiega «come è calcolato» (tooltip/popover) | I numeri della dashboard non hanno una definizione verificabile | auditor | `dashboard`, `smartcard` (solo frontend) | **fuori dagli schemi** |
| 9 | Andamento della qualità nel tempo salvato in `settings` (nessuna nuova tabella) | Un singolo report non mostra se si migliora o peggiora | qualità | dataservice `SETTING_KEYS`, `db.ts`, FE grafico | **fuori dagli schemi**; tocca `dataservice/src/index.ts` (PR #27) |
| 10 | Validazione IPv4/VLAN in creazione, modifica e import con segnalazione | Valori di rete non validi entrano nell'inventario | qualità | `csvImport.ts`, `routes/hosts.ts`, dataservice | tocca `routes/hosts.ts` (PR #25) |
| 11 | Riconciliazione siti ↔ host (host reali non censiti o dismessi dietro un VIP) | Un sito può puntare a macchine che non esistono più | qualità | cross-source / nuova rotta | **assorbita in #1** (controlli `sito_host_*`) |
| 12 | Coerenza CVE ↔ inventario (CVE in analisi senza score/vendor, asset dismessi) | Le CVE tracciate restano incomplete finché qualcuno non lancia l'arricchimento | qualità / auditor | `routes/cves.ts`, FE | rimandata: il controllo `cve_in_analisi_incompleta` è uscito dalla prima versione di #1 per il vincolo delle 300 righe; `routes/cves.ts` in PR #25 |
| 13 | Endpoint `/healthz`, `/readyz`, `/api/version` (#19) | Monitoraggio e deploy non possono distinguere «vivo» da «pronto» né leggere la versione | integratore | `index.ts`, nuova rotta | sprint PM |
| 14 | Service account / API key (#18) | Le integrazioni devono usare la password di una persona | integratore | `middleware/auth.ts`, dataservice (nuova tabella), Settings | sprint PM; `middleware/auth.ts` in PR #25; > 300 righe |
| 15 | Identificativi esterni vCenter/ITSM sugli host + import da export vCenter (#20) | Correlazione host↔VM↔ticket solo per hostname | integratore | dataservice schema/import, `routes/hosts.ts`, `machine` | sprint PM; > 300 righe; file in PR #25/#27 |

Idee riguardanti la persona o l'area: 1–12 (12 su 15). Fuori dagli schemi: 6, 7, 8, 9.

### Valutazione (ordinata per punteggio)

| Pos | # | Idea | Val | Fatt | Rischio | Riuso | Sic | Pesato | Bonus/Malus | **Totale** |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 | Report Qualità dati | 5 | 4 | 4 | 4 | 5 | 49 | — | **49** |
| 2 | 5 | Pulsanti Anomalie (preset) | 3 | 5 | 4 | 5 | 5 | 49 | — | **49** |
| 3 | 8 | Definizioni tracciabili sui contatori | 2 | 5 | 5 | 4 | 5 | 48 | — | 48 |
| 4 | 4 | Indice di completezza per host | 3 | 5 | 4 | 3 | 5 | 47 | — | 47 |
| 4 | 11 | Riconciliazione siti ↔ host | 4 | 4 | 4 | 4 | 5 | 47 | — | 47 |
| 4 | 13 | Health/readiness/version (#19) | 3 | 5 | 5 | 3 | 4 | 46 | +1 sprint | 47 |
| 7 | 2 | Activity log filtri + export | 4 | 4 | 4 | 3 | 4 | 43 | −1 (#27) | 42 |
| 8 | 6 | Snapshot firmato | 3 | 4 | 4 | 3 | 4 | 41 | — | 41 |
| 8 | 7 | Lettera all'auditor | 4 | 3 | 4 | 4 | 4 | 41 | — | 41 |
| 10 | 12 | Coerenza CVE ↔ inventario | 3 | 3 | 3 | 4 | 5 | 40 | — | 40 |
| 11 | 3 | Storico modifiche per host | 4 | 3 | 3 | 3 | 4 | 38 | −1 (#27) | 37 |
| 12 | 10 | Validazione IP/VLAN | 3 | 3 | 3 | 3 | 4 | 36 | −1 (#25) | 35 |
| 13 | 9 | Andamento qualità in settings | 2 | 3 | 3 | 3 | 4 | 34 | −1 (#27) | 33 |
| 14 | 14 | Service account / API key (#18) | 4 | 2 | 3 | 3 | 3 | 32 | +1 sprint, −1 (#25) | 32 |
| 14 | 15 | Identificativi esterni (#20) | 4 | 1 | 3 | 3 | 4 | 32 | +1 sprint, −1 (#25/#27) | 32 |

### Scelta e scarti

- **Scelta: #1 Report «Qualità dati»** — massimo punteggio, centra persona (auditor) e area (qualità dei dati), realizzabile
  entro 300 righe nette con nuovi file (nessun conflitto con le PR aperte), assorbe #11; la parte CVE di #12 è stata rimandata
  per restare nel budget (prima versione: 13 controlli su host, servizi e siti). A parità di punteggio
  #5 è una UI per preset già esistenti: resta come quick win futuro (il report rende già raggiungibili i record non conformi).
- **Rimandate (non scartate)**: #5, #8, #4, #13 (quick win per la prossima sessione o per il PM); #2/#3 dopo il merge di #27
  per evitare conflitti su `dataservice/src/index.ts`; #6/#7 dopo #1 (ne riusano il motore).
- **Scartate in questa sessione**: #14 e #15 superano il vincolo delle 300 righe e toccano `middleware/auth.ts`, `routes/hosts.ts`,
  `dataservice/src/{index,imports}.ts` oggi in PR di REFACTOR (#25, #27); #15 richiede inoltre una migrazione di schema.
  Nessuna idea richiede servizi a pagamento, migrazioni distruttive o nuove dipendenze.
