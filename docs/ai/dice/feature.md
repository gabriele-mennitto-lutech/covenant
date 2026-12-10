# Log del dado — agent FEATURE

Una riga per esecuzione. Seme da `python3 -c "import secrets; print(secrets.randbelow(10**9))"`, riusato per tutte le
estrazioni nell'ordine: NUM_IDEE, NUM_FEATURE, PERSONA, AREA, VINCOLO_CREATIVO, PESI (valore, fattibilità, rischio, riuso; sicurezza fissa a 3).

| Data | Seme | NUM_IDEE | NUM_FEATURE | PERSONA | AREA | VINCOLO_CREATIVO | PESI (val/fatt/rischio/riuso/sic) | Rilanci e motivo | Valori inventati |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-10 | 684603086 | 15 | 1 | auditor | qualità dei dati | massimo 300 righe nette di codice | 2 / 3 / 2 / 1 / 3 | nessuno (prima esecuzione, nessun vincolo anti-ripetizione; tutti i valori praticabili) | nessuno. Interpretazione del vincolo: righe **nette** (aggiunte − rimosse) nei soli file sorgente `.ts/.html/.css` di produzione, esclusi test (`*.spec.ts`, `*.test.ts`), documentazione, CHANGELOG e OpenAPI; misurato con `git diff --numstat` e riportato nella PR. **Esito:** 289 righe nette di codice (non vuote, non di solo commento) / 371 grezze; per rientrare, la prima versione rinuncia a `maxItems`, al controllo CVE e a `sito_senza_host` (follow-up). |
