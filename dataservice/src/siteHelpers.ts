/** Colonne della tabella sites modificabili dal client (whitelist anti SQL-injection sugli identificatori). */
export const SITE_WRITABLE_COLUMNS = [
    'url_aliases', 'ambiente', 'servizio', 'porta', 'ip_reali', 'host_reali', 'nome_vip', 'note', 'tls_config'
] as const;

const SITE_WRITABLE_SET: ReadonlySet<string> = new Set(SITE_WRITABLE_COLUMNS);

/**
 * Mantiene solo le colonne supportate della tabella sites, escludendo l'id (mai modificabile dal client).
 * Le chiavi del payload non devono mai finire in una query come identificatori senza passare da qui.
 */
export function pickWritableSiteFields(payload: unknown): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return result;
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
        if (SITE_WRITABLE_SET.has(key)) result[key] = value;
    }
    return result;
}
