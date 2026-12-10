import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import qualityRouter, { isDataQualityEnabled } from './quality';

const fixtures = {
    hosts: [{ id: 1, hostname: 'srv-001', ambiente: 'PRODUZIONE', servizio: '', riferimento: 'Team', applicazione: 'App', locazione: 'DC', manutenzione: 'Std', os: 'Windows Server 2022', ipfe: '10.0.0.1' }],
    services: [{ id: 1, servizio: 'PORTALE', stato: 'Attivo' }],
    sites: [{ id: 1, nome_vip: 'VIP', host_reali: 'srv-001', ip_reali: '10.0.0.9' }],
    cves: { items: [{ id: 7, cve_id: 'CVE-2024-0007', stato: 'IN_ANALISI', score: null, vendor: 'x' }], total: 1 }
};
let dataservice: Server;
let api: Server;
let apiUrl = '';
let dataserviceDown = false;

const listen = (app: express.Express) => new Promise<Server>(resolve => { const server = app.listen(0, '127.0.0.1', () => resolve(server)); });
const port = (server: Server) => (server.address() as { port: number }).port;

before(async () => {
    const fake = express();
    fake.use((req, res, next) => dataserviceDown ? res.destroy() : next());
    fake.get('/data/hosts', (req, res) => res.json(fixtures.hosts));
    fake.get('/data/services', (req, res) => res.json(fixtures.services));
    fake.get('/data/sites', (req, res) => res.json(fixtures.sites));
    fake.get('/data/cves', (req, res) => {
        assert.equal(req.query.stato, 'IN_ANALISI');
        assert.equal(req.query.pageSize, '1000');
        res.json(fixtures.cves);
    });
    dataservice = await listen(fake);
    process.env.DATASERVICE_URL = `http://127.0.0.1:${port(dataservice)}`;
    const app = express();
    app.use('/api/quality', qualityRouter);
    api = await listen(app);
    apiUrl = `http://127.0.0.1:${port(api)}/api/quality`;
});
after(() => { dataservice.close(); api.close(); });
beforeEach(() => { delete process.env.FEATURE_DATA_QUALITY; dataserviceDown = false; });

test('GET /api/quality restituisce il report JSON costruito dai dati del dataservice (AC1)', async () => {
    const response = await fetch(apiUrl);
    assert.equal(response.status, 200);
    const report = await response.json();
    assert.deepEqual(report.scope, { hosts: 1, activeHosts: 1, services: 1, sites: 1, cvesInAnalisi: 1, cvesTruncated: false });
    assert.equal(report.summary.alta, 1);
    assert.equal(report.summary.compliancePercent, 0);
    assert.equal(report.checks.find((check: any) => check.id === 'host_senza_servizio').items[0].label, 'srv-001');
    assert.equal(report.checks.find((check: any) => check.id === 'cve_in_analisi_incompleta').count, 1);
});

test('maxItems: default 100, accettato 1-500, altrimenti 400 (AC9)', async () => {
    for (const value of ['0', '501', 'abc', '1.5', '', '-1', '10&maxItems=20']) {
        const response = await fetch(`${apiUrl}?maxItems=${value}`);
        assert.equal(response.status, 400, `maxItems=${value}`);
        assert.deepEqual(await response.json(), { error: 'Invalid maxItems (1-500)' });
    }
    for (const value of ['1', '500', '007']) assert.equal((await fetch(`${apiUrl}?maxItems=${value}`)).status, 200, `maxItems=${value}`);
});

test('GET /api/quality/export scarica il CSV completo con nome file datato (AC4)', async () => {
    const response = await fetch(`${apiUrl}/export`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(response.headers.get('content-disposition') ?? '', /^attachment; filename="qualita-dati-\d{4}-\d{2}-\d{2}\.csv"$/);
    const csv = Buffer.from(await response.arrayBuffer()).toString('utf8');
    assert.ok(csv.startsWith('\uFEFFControllo;Gravità;Tipo;Id;Elemento;Contesto;Dettaglio\r\n'));
    assert.ok(csv.includes('Host senza servizio;alta;host;1;srv-001;PRODUZIONE;Campo «servizio» vuoto\r\n'));
});

test('flag FEATURE_DATA_QUALITY disattivo: 404 su entrambe le rotte (AC6)', async () => {
    for (const value of ['false', '0', 'off', ' OFF ']) {
        process.env.FEATURE_DATA_QUALITY = value;
        assert.equal(isDataQualityEnabled(), false, value);
        assert.equal((await fetch(apiUrl)).status, 404);
        const response = await fetch(`${apiUrl}/export`);
        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: 'Data quality report is disabled' });
    }
    for (const value of ['true', '1', 'on', '']) {
        process.env.FEATURE_DATA_QUALITY = value;
        assert.equal(isDataQualityEnabled(), true, value);
    }
});

test('dataservice non disponibile: 502 con messaggio fisso (AC5)', async () => {
    dataserviceDown = true;
    for (const path of ['', '/export']) {
        const response = await fetch(`${apiUrl}${path}`);
        assert.equal(response.status, 502);
        assert.deepEqual(await response.json(), { error: 'Dataservice unavailable' });
    }
});
