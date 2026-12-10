import { Router } from 'express';
import axios from 'axios';
import { buildQualityCsv, buildQualityReport, QualityInput } from '../services/dataQuality';
import { logger } from '../utils/syslogger';

const router = Router();

/** Feature flag: FEATURE_DATA_QUALITY=false|0|off disattiva le API (404), default attivo. */
export const isDataQualityEnabled = (): boolean => !/^(false|0|off)$/i.test(String(process.env.FEATURE_DATA_QUALITY ?? '').trim());

/** Lettura fresca dal dataservice (4 chiamate in parallelo); le CVE sono paginate, oltre 1000 il report lo dichiara. */
async function loadQualityInput(): Promise<QualityInput> {
    const base = process.env.DATASERVICE_URL || 'http://localhost:9992';
    const get = <T>(path: string) => axios.get<T>(`${base}${path}`, { timeout: 15000 }).then(response => response.data);
    const [hosts, services, sites, cves] = await Promise.all([
        get<any[]>('/data/hosts'), get<any[]>('/data/services'), get<any[]>('/data/sites'),
        get<{ items: any[]; total: number }>('/data/cves?stato=IN_ANALISI&pageSize=1000')
    ]);
    return { hosts, services, sites, cves: cves.items ?? [], cvesTotal: cves.total ?? 0 };
}

router.use((req, res, next) => isDataQualityEnabled() ? next() : res.status(404).json({ error: 'Data quality report is disabled' }));

/**
 * @openapi
 * /api/quality:
 *   get:
 *     tags: [Qualità dati]
 *     summary: Report dei controlli di qualità dell'inventario
 *     description: Esegue le regole documentate in docs/features/data-quality-report.md su host, servizi, siti e CVE in analisi. Disponibile anche agli utenti readonly.
 *     parameters:
 *       - { in: query, name: maxItems, schema: { type: integer, minimum: 1, maximum: 500, default: 100 }, description: Record restituiti per controllo (il conteggio resta completo) }
 *     responses:
 *       '200': { description: generatedAt, scope, summary (rilievi per gravità, indice di conformità) e checks con items }
 *       '400': { description: maxItems non valido }
 *       '401': { description: Autenticazione richiesta }
 *       '404': { description: Funzione disattivata (FEATURE_DATA_QUALITY) }
 *       '502': { description: Dataservice non disponibile }
 * /api/quality/export:
 *   get:
 *     tags: [Qualità dati]
 *     summary: Export CSV di tutti i rilievi (UTF-8 con BOM, separatore ";")
 *     responses:
 *       '200': { description: "Colonne Controllo;Gravità;Tipo;Id;Elemento;Contesto;Dettaglio", content: { text/csv: {} } }
 *       '401': { description: Autenticazione richiesta }
 *       '404': { description: Funzione disattivata }
 *       '502': { description: Dataservice non disponibile }
 */
router.get('/', async (req, res) => {
    const raw = req.query.maxItems;
    const maxItems = raw === undefined ? 100 : Number(raw);
    if ((raw !== undefined && (typeof raw !== 'string' || !/^\d+$/.test(raw))) || maxItems < 1 || maxItems > 500) {
        return res.status(400).json({ error: 'Invalid maxItems (1-500)' });
    }
    try {
        res.json(buildQualityReport(await loadQualityInput(), maxItems));
    } catch (error: any) {
        logger.error('Data quality report failed:', error?.message);
        res.status(502).json({ error: 'Dataservice unavailable' });
    }
});

router.get('/export', async (req, res) => {
    try {
        const csv = buildQualityCsv(buildQualityReport(await loadQualityInput(), Number.POSITIVE_INFINITY));
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="qualita-dati-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.send(csv);
    } catch (error: any) {
        logger.error('Data quality export failed:', error?.message);
        res.status(502).json({ error: 'Dataservice unavailable' });
    }
});

export default router;
