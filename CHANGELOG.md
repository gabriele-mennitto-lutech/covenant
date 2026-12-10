# Changelog

Tutte le modifiche rilevanti per l'utente sono documentate in questo file.
Il formato segue [Keep a Changelog](https://keepachangelog.com/it/1.1.0/).

## [Unreleased]

### Aggiunto

- **Report «Qualità dati»** (`/data-quality`, voce di menu «Qualità dati»): 14
  controlli di completezza e coerenza dell'inventario su host, servizi e siti
  (hostname/owner/servizio/applicazione/locazione/manutenzione mancanti, OS fuori
  perimetro, hostname e IP duplicati, IP non validi, servizi non censiti o
  orfani, siti con host non censiti o dismessi), indice di conformità degli host
  attivi, definizione verificabile di ogni regola, link ai record non conformi
  ed export CSV completo. Disponibile anche agli utenti readonly. API
  `GET /api/quality` e `GET /api/quality/export`; flag `FEATURE_DATA_QUALITY`
  (back-end) e `FEATURE_FLAGS.dataQuality` (front-end). Dettagli in
  [docs/features/data-quality-report.md](docs/features/data-quality-report.md).
