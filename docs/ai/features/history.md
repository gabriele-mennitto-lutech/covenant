# Storico delle feature dell'agent FEATURE

Una riga per sessione: cosa è stato consegnato, dove, con quale esito. Il backlog delle idee non scelte è in
[`backlog.md`](backlog.md); il log del dado in [`../dice/feature.md`](../dice/feature.md).

| Data | Feature | Specifica | Branch / PR | Stato | Note |
|---|---|---|---|---|---|
| 2026-12-10 | Report «Qualità dati» (`/data-quality`, `GET /api/quality[/export]`) | [`docs/features/data-quality-report.md`](../../features/data-quality-report.md) | `ai/feature/2026-12-10-data-quality-report` | PR aperta, in revisione | Dado: auditor / qualità dei dati / max 300 righe nette. 13 controlli su host, servizi e siti; flag `FEATURE_DATA_QUALITY` + `FEATURE_FLAGS.dataQuality`. Rimandati a follow-up: `maxItems`, controllo CVE, `sito_senza_host`. Claim #40. |
