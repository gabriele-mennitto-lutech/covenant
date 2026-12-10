import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';

/**
 * Verifica che il gateway non componga mai URL verso il dataservice a partire da un
 * `:id` non numerico. Il dataservice e' sostituito da un server HTTP locale che registra
 * le richieste ricevute.
 */
interface SeenRequest { method: string; url: string; }

const seen: SeenRequest[] = [];
let fakeDataservice: http.Server;
let gateway: http.Server;
let gatewayUrl = '';

before(async () => {
    fakeDataservice = http.createServer((req, res) => {
        seen.push({ method: req.method || '', url: req.url || '' });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: true, echo: req.url }));
    });
    await new Promise<void>(resolve => fakeDataservice.listen(0, '127.0.0.1', resolve));
    const port = (fakeDataservice.address() as { port: number }).port;
    process.env.DATASERVICE_URL = `http://127.0.0.1:${port}`;

    // import dinamico: la rotta legge DATASERVICE_URL al caricamento del modulo
    const { default: mailingRouter } = await import('./mailing');
    const app = express();
    app.use(express.json());
    app.use('/api/mailing', mailingRouter);
    gateway = app.listen(0, '127.0.0.1');
    await new Promise<void>(resolve => gateway.once('listening', resolve));
    gatewayUrl = `http://127.0.0.1:${(gateway.address() as { port: number }).port}`;
});

after(async () => {
    await new Promise<void>(resolve => gateway.close(() => resolve()));
    await new Promise<void>(resolve => fakeDataservice.close(() => resolve()));
});

describe('rotte mailing con :id', () => {
    it('inoltra al dataservice solo id numerici e restituisce la sua risposta', async () => {
        seen.length = 0;
        const res = await fetch(`${gatewayUrl}/api/mailing/templates/7`, { method: 'DELETE' });
        assert.equal(res.status, 200);
        assert.deepEqual(await res.json(), { success: true, echo: '/data/mail_templates/7' });
        assert.deepEqual(seen, [{ method: 'DELETE', url: '/data/mail_templates/7' }]);
    });

    it('[negativo] un id con traversal codificato riceve 400 e il dataservice non viene contattato', async () => {
        seen.length = 0;
        const res = await fetch(`${gatewayUrl}/api/mailing/templates/1%2F..%2F..%2Fhosts%2F5`, {
            method: 'DELETE'
        });
        assert.equal(res.status, 400);
        assert.deepEqual(await res.json(), { error: 'Invalid template id' });
        assert.deepEqual(seen, []);
    });

    it('[negativo] PUT con id non numerico riceve 400 senza inoltro', async () => {
        seen.length = 0;
        for (const bad of ['abc', '-3', '1.5', '2%2F3']) {
            const res = await fetch(`${gatewayUrl}/api/mailing/templates/${bad}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: 't', content: 'c' })
            });
            assert.equal(res.status, 400, bad);
        }
        assert.deepEqual(seen, []);
    });
});
