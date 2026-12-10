# Log del dado — agent REFACTOR

Una riga per esecuzione. Seme da `python3 -c "import secrets; print(secrets.randbelow(10**9))"`, riusato per tutte le
estrazioni nell'ordine: TEMA_FOCUS, LENTE, MODULO_SORPRESA (pool = `git ls-files` filtrato su `angular-app/src`,
`back-end/src`, `dataservice/src` con estensione `.ts`/`.html`, esclusi `*.spec.ts`, `test*.ts|js`, `data/`, vendor e
asset; 101 candidati il 2026-12-10), TECNICA, NUM_INTERVENTI, SFIDA_BONUS.

| Data | Seme | TEMA_FOCUS | LENTE | MODULO_SORPRESA | TECNICA | NUM_INTERVENTI | SFIDA_BONUS | Rilanci e motivo | Valori inventati e descrizione |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-10 | 626776578 | INVENTA → **controllo degli accessi e integrità dell'audit trail** | pentester | `angular-app/src/app/components/wip/wip.component.ts` | Strategy | 3 | INVENTA → **test reali per i servizi Node** | nessuno (prima esecuzione: nessun vincolo anti-ripetizione; modulo sorpresa fattibile: componente non instradato → rimozione codice morto) | **Tema:** chi può fare cosa, come l'identità dell'attore viaggia dal browser al dataservice (`req.user`, `X-Actor`, `activity_logs`) e se l'audit trail può essere falsificato o aggirato (RBAC centralizzato, token in query, traversal degli id, SQL identifier injection al confine gateway→dataservice, TLS LDAP). Non presente nel pool né nel log. **Sfida:** lasciare `back-end` e `dataservice` con uno script `npm test` eseguibile in CI (node:test + ts-node, zero nuove dipendenze) con almeno 25 test, di cui almeno 5 negativi di sicurezza (input ostile o accesso non autorizzato). |
