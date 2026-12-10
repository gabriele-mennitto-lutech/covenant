# Log del dado — agent PM

Una riga per esecuzione. Il seme è generato con `python3 -c "import secrets; print(secrets.randbelow(10**9))"` e riusato per tutte le estrazioni (`random.seed(SEME)`), nell'ordine: NUM_SPRINT, MIX (feature, debito; rilancio se bug/sicurezza < 10), LENTE_PO, METRICA_FOCUS, ARCHEOLOGIA, ordine del pool di archeologia, eventuali rilanci.

| Data | Seme | NUM_SPRINT | MIX (feature/debito/bug-sic.) | LENTE_PO | METRICA_FOCUS | ARCHEOLOGIA | Rilanci e note | Valori inventati |
|---|---|---|---|---|---|---|---|---|
| 2026-12-10 | 865220228 | 4 | 52 / 35 / 13 (1 tentativo) | chi deve integrare il CMDB con altri sistemi | lead time delle PR | 4 | METRICA_FOCUS: prima estrazione «issue ferme da tempo» impraticabile (0 issue nella repo prima di oggi) → rilancio #1 proseguendo la sequenza del seme → «lead time delle PR». ARCHEOLOGIA=4 ma il pool ammissibile (issue/PR > 30 giorni, non `ai-claim`) contiene solo PR #1: pool esteso, con estrazione dal seme, a commit diretti su `main` e branch uniti non cancellati (ordine estratto: a86bc29 «Boh», PR #1, 24b6c9c «Repo migration», branch `docs/soc-windows-agent-rules`). | DOMANDA_STRATEGICA: «Se domani l'ITSM e vCenter dovessero leggere Covenant via API, cosa li farebbe desistere dopo un giorno?» |
