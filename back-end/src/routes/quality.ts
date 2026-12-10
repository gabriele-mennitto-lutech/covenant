import { Router, Response } from 'express';
import axios from 'axios';
import { buildQualityCsv, buildQualityReport, QualityInput } from '../services/dataQuality';
import { logger } from '../utils/syslogger';

const router = Router();

/** Feature flag: FEATURE_DATA_QUALITY=false|0|off disattiva le API (404), default attivo. */
export const isDataQualityEnabled = (): boolean => !/^(false|0|off)$/i.test(String(process.env.FEATURE_DATA_QUALITY ?? '').trim());

/** Lettura fresca dal dataservice (3 chiamate in parallelo). */
async function loadQualityInput(): Promise<QualityInput> {
    const base = process.env.DATASERVICE_URL || 'http://localhost:9992';
    const get = <T>(path: string) => axios.get<T>(`${base}${path}`, { timeout: 15000 }).then(response => response.data);
    const [hosts, services, sites] = await Promise.all([get<any[]>('/data/hosts'), get<any[]>('/data/services'), get<any[]>('/data/sites')]);
    return { hosts, services, sites };
}

/** Esegue `send` con i dati del dataservice; in caso di errore risponde 502 senza esporre dettagli interni. */
async function withInput(res: Response, send: (input: QualityInput) => void): Promise<void> {
    try {
        send(await loadQualityInput());
    } catch (error: any) {
        logger.error('Data quality report failed:', error?.message);
        res.status(502).json({ error: 'Dataservice unavailable' });
    }
}

router.use((req, res, next) => isDataQualityEnabled() ? next() : res.status(404).json({ error: 'Data quality report is disabled' }));

/**
 * @openapi
 * /api/quality:
 *   get:
 *     tags: [Qualità dati]
 *     summary: Report dei controlli di qualità dell'inventario
 *     description: Esegue le regole documentate in docs/features/data-quality-report.md su host, servizi e siti. Disponibile anche agli utenti readonly.
 *     responses:
 *       '200': { description: generatedAt, scope, summary (rilievi per gravità, indice di conformità) e checks con i primi 100 items (count e truncated restano completi) }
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
router.get('/', (req, res) => withInput(res, input => res.json(buildQualityReport(input))));

router.get('/export', (req, res) => withInput(res, input => {
    const csv = buildQualityCsv(buildQualityReport(input, Number.POSITIVE_INFINITY));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="qualita-dati-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
}));

export default router;
