# Registro rischi — Covenant (agent PM)

Ultimo aggiornamento: **2026-12-10**. Scala: probabilità e impatto **Bassa / Media / Alta**; esposizione = combinazione. Ogni rischio cita l'evidenza (comando o file) e la mitigazione con issue.

| ID | Rischio | Evidenza | Prob. | Impatto | Esposizione | Mitigazione / owner | Stato |
|---|---|---|---|---|---|---|---|
| R1 | `back-end/src/data/hostsStore.ts` non recuperabile → back-end non compilabile, parte della cache host da riscrivere | `git check-ignore -v`, `git log --all -- back-end/src/data` vuoto | Media | Alto | **Alta** | #2; decisione D1; piano B: REFACTOR ricostruisce il modulo dalle 3 funzioni usate con test | aperto |
| R2 | DoS pre-autenticazione (GHSA-27r3-jxmh-p828) su back-end 9991 e dataservice 9992 | audit SCA 2026-12-10; `bodyParser.json()` globale prima di auth | Media | Alto | **Alta** | #3; mitigazione temporanea `inflate: false`; firewall VM su 9992 solo dal back-end | aperto |
| R3 | Repo pubblica senza licenza con dettagli interni (gruppi AD, path/username workstation, regole operative SOC) | `gh repo view` → PUBLIC; `back-end/.env.example`, `comandi_avvio.txt` | Alta | Medio | **Alta** | #15 (decisione D2), placeholder negli esempi | aperto |
| R4 | Componenti EOL: Angular 19.2 (11 advisory senza patch), Node 20 (EOL 2026-04-30), `xlsx` senza canale di patch, `swagger-jsdoc` che pinna `glob@11` | registry npm, tabella release Angular, `nodejs/Release` | Alta | Alto | **Alta** | #8 (D3), #7 (D4), #5, #4; Dependabot (#14) per intercettare le nuove advisory | aperto |
| R5 | Nessuna CI né branch protection: PR unite senza verifica (PR #1: 2 min, 0 review), 3 commit diretti su 5 | `gh pr view 1`, `git log` | Alta | Medio | **Alta** | #13, #17, #16 (CODEOWNERS) | aperto |
| R6 | Agent AI concorrenti senza identità git distinta («AI Assistant <bot@example.com>») e senza test → regressioni non attribuibili | `git shortlog`, `npm test` assente | Media | Medio | Media | trailer `Co-authored-by`, #9, protocollo di coordinamento (`ai-claim`, branch `ai/*`) | aperto |
| R7 | Capacità: un solo maintainer umano è anche l'unico decisore e reviewer | `gh pr view 1` (merged by author), 3 autori totali | Alta | Medio | **Alta** | decisioni chiuse nel report (§13), sprint di 4 elementi, quick win amministrativi | aperto |
| R8 | Nessun ambiente di test rappresentativo (LDAP/AD, IIS, Windows) nella CI → feature di auth/API key e deploy validati solo in produzione | README (prerequisiti LDAP/IIS), assenza di workflow | Media | Medio | Media | #13 con mock LDAP (es. container `ldap` solo per test) e smoke test su VM di staging; `AUTH_MODE=local` per i test | aperto |
| R9 | Dataservice senza autenticazione raggiungibile oltre il back-end (CORS non protegge chiamate server-to-server) | `dataservice/README.md`, `dataservice/src/index.ts` | Media | Alto | **Alta** | firewall host-based sulla VM; in roadmap: token di servizio tra back-end e dataservice (estensione di #18) | aperto |
| R10 | `trust proxy: 1` sul back-end: se la porta 9991 è raggiungibile bypassando IIS, `X-Forwarded-For` è falsificabile (rate limit e activity log) | `back-end/src/index.ts:30` | Bassa | Medio | Media | esporre 9991 solo a IIS; documentare in README; valutare `trust proxy` con lista IP | aperto |
| R11 | Perdita dati SQLite in WAL con backup a caldo o import massivi senza backup | README «Database e backup separati» | Bassa | Alto | Media | procedura di backup documentata; in backlog: endpoint di backup consistente (`VACUUM INTO`) | aperto |
| R12 | Migrazione Angular su 3 major con PrimeNG → regressioni UI diffuse | #8, 26 componenti, 7 spec | Alta | Medio | **Alta** | una PR per major, smoke test documentato, aumentare le spec prima della migrazione (#9 lato FE) | aperto |

## Rischi chiusi
Nessuno (prima edizione).

## Note metodologiche
- Le CVE non raggiungibili (ip-address, qs, catena swagger-jsdoc, tar/node-gyp, axios/follow-redirects nel bundle browser) non sono rischi separati: sono tracciate in #4/#5 con motivazione e rientrano in R4 come debito di ciclo di vita.
- Il registro viene riletto a ogni esecuzione del PM; un rischio si chiude solo con evidenza (issue chiusa, comando che dimostra il nuovo stato).
