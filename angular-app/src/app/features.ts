/** Feature flag del front-end: con `false` la funzione sparisce da menu e route e il comportamento resta quello precedente. */
export const FEATURE_FLAGS: Record<'dataQuality', boolean> = {
  /** Report «Qualità dati» (docs/features/data-quality-report.md); lato back-end: FEATURE_DATA_QUALITY */
  dataQuality: true
};
