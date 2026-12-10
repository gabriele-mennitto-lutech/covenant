import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import qualityRouter, { isDataQualityEnabled } from './quality';

const host = (id: number, servizio: string) => ({ id, hostname: `srv-${id}`, ambiente: 'PRODUZIONE', servizio, riferimento: 'Team', applicazione: 'App', locazione: 'DC', manutenzione: 'Std', os: 'Windows Server 2022', ipfe: `10.0.${Math.floor(id / 250)}.${id % 250}` });
const fixtures = {
    hosts: [host(1, ''), ...Array.from({ length: 120 }, (_, index) => host(index + 2, 'FANTASMA'))],
    services: [{ id: 1, servizio: 'PORTALE', stato: 'Attivo' }],
    sites: [{ id: 1, nome_vip: 'VIP', host_reali: 'srv-1', ip_reali: '10.0.0.9' }]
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
    assert.deepEqual(report.scope, { hosts: 121, activeHosts: 121, services: 1, sites: 1 });
    assert.deepEqual(report.summary, { alta: 1, media: 120, bassa: 1, total: 122, compliantHosts: 0, compliancePercent: 0 });
    assert.equal(report.checks.find((check: any) => check.id === 'host_senza_servizio').items[0].label, 'srv-1');
    const truncated = report.checks.find((check: any) => check.id === 'host_servizio_non_censito');
    assert.deepEqual([truncated.count, truncated.items.length, truncated.truncated], [120, 100, true], 'items limitati a 100, conteggio completo');
});

test('GET /api/quality/export scarica il CSV completo con nome file datato (AC4)', async () => {
    const response = await fetch(`${apiUrl}/export`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.match(response.headers.get('content-disposition') ?? '', /^attachment; filename="qualita-dati-\d{4}-\d{2}-\d{2}\.csv"$/);
    const csv = Buffer.from(await response.arrayBuffer()).toString('utf8');
    assert.ok(csv.startsWith('\uFEFFControllo;Gravità;Tipo;Id;Elemento;Contesto;Dettaglio\r\n'));
    assert.ok(csv.includes('Host senza servizio;alta;host;1;srv-1;PRODUZIONE;Campo «servizio» vuoto\r\n'));
    assert.equal(csv.split('\r\n').length - 2, 122, 'il CSV contiene tutti i rilievi, non solo i primi 100');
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
