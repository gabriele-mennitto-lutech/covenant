import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Request, Response } from 'express';
import { authMiddleware } from './auth';
import { createSession, revokeSession } from '../auth/sessionStore';

/**
 * Caratterizzazione del middleware di autenticazione/autorizzazione:
 * - rotte esenti (OPTIONS, /auth/login)
 * - 401 senza token o con token sconosciuto
 * - sessione valida: req.user e req.authToken valorizzati
 * - regola RBAC: metodi mutanti solo per admin, eccetto /auth/logout
 * - token in query string accettato solo su GET (uso previsto: EventSource)
 */

interface FakeResponse { statusCode: number | null; body: unknown; }

function fakeReq(init: { method: string; path: string; authorization?: string; query?: Record<string, string> }): Request {
    const headers: Record<string, string> = {};
    if (init.authorization) headers.authorization = init.authorization;
    return {
        method: init.method,
        path: init.path,
        query: init.query ?? {},
        header: (name: string) => headers[name.toLowerCase()]
    } as unknown as Request;
}

function fakeRes(): Response & FakeResponse {
    const res: Record<string, unknown> = { statusCode: null, body: undefined };
    res.status = (code: number) => { res.statusCode = code; return res; };
    res.json = (payload: unknown) => { res.body = payload; return res; };
    return res as unknown as Response & FakeResponse;
}

function run(req: Request) {
    const res = fakeRes();
    let nextCalled = false;
    authMiddleware(req, res, () => { nextCalled = true; });
    return { res, nextCalled, req };
}

const openSessions: string[] = [];
function sessionFor(role: 'admin' | 'readonly'): string {
    const token = createSession({ username: role.toUpperCase(), role }).token;
    openSessions.push(token);
    return token;
}

afterEach(() => {
    while (openSessions.length) revokeSession(openSessions.pop() as string);
});

describe('authMiddleware — rotte esenti', () => {
    it('lascia passare le preflight OPTIONS e il login senza token', () => {
        assert.equal(run(fakeReq({ method: 'OPTIONS', path: '/hosts' })).nextCalled, true);
        assert.equal(run(fakeReq({ method: 'POST', path: '/auth/login' })).nextCalled, true);
    });
});

describe('authMiddleware — autenticazione', () => {
    it('[negativo] senza token risponde 401 e non prosegue', () => {
        const { res, nextCalled } = run(fakeReq({ method: 'GET', path: '/hosts' }));
        assert.equal(nextCalled, false);
        assert.equal(res.statusCode, 401);
        assert.deepEqual(res.body, { error: 'Authentication required' });
    });

    it('[negativo] schema diverso da Bearer, token sconosciuto o revocato: 401', () => {
        const token = sessionFor('admin');
        assert.equal(run(fakeReq({ method: 'GET', path: '/hosts', authorization: `Basic ${token}` })).res.statusCode, 401);
        assert.equal(run(fakeReq({ method: 'GET', path: '/hosts', authorization: 'Bearer non-esiste' })).res.statusCode, 401);
        revokeSession(token);
        const { res } = run(fakeReq({ method: 'GET', path: '/hosts', authorization: `Bearer ${token}` }));
        assert.equal(res.statusCode, 401);
        assert.deepEqual(res.body, { error: 'Invalid or expired session' });
    });

    it('con sessione valida valorizza req.user e req.authToken (tipizzati) e prosegue', () => {
        const token = sessionFor('readonly');
        const { req, nextCalled } = run(fakeReq({ method: 'GET', path: '/hosts', authorization: `bearer ${token}` }));
        assert.equal(nextCalled, true);
        assert.deepEqual(req.user, { username: 'READONLY', role: 'readonly' });
        assert.equal(req.authToken, token);
    });

    it('accetta il token in query string solo sulle GET (EventSource)', () => {
        const token = sessionFor('readonly');
        assert.equal(run(fakeReq({ method: 'GET', path: '/notifications/stream', query: { token } })).nextCalled, true);
        const post = run(fakeReq({ method: 'POST', path: '/hosts', query: { token } }));
        assert.equal(post.nextCalled, false);
        assert.equal(post.res.statusCode, 401);
    });
});

describe('authMiddleware — autorizzazione per ruolo', () => {
    it('[negativo] readonly non puo\' usare metodi mutanti: 403 con messaggio esplicito', () => {
        const token = sessionFor('readonly');
        for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
            const { res, nextCalled } = run(fakeReq({ method, path: '/hosts/1', authorization: `Bearer ${token}` }));
            assert.equal(nextCalled, false, method);
            assert.equal(res.statusCode, 403, method);
            assert.deepEqual(res.body, { error: 'Write operations are allowed only for admin users' });
        }
    });

    it('readonly puo\' comunque fare logout (POST /auth/logout)', () => {
        const token = sessionFor('readonly');
        assert.equal(run(fakeReq({ method: 'POST', path: '/auth/logout', authorization: `Bearer ${token}` })).nextCalled, true);
    });

    it('admin puo\' usare i metodi mutanti', () => {
        const token = sessionFor('admin');
        for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
            assert.equal(run(fakeReq({ method, path: '/hosts/1', authorization: `Bearer ${token}` })).nextCalled, true, method);
        }
    });
});
