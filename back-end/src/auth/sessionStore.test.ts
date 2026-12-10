import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
    createSession,
    getSession,
    revokeSession
} from './sessionStore';
import { authenticateLocalUser, authenticateUser } from './authenticators';

/**
 * Test di caratterizzazione: fissano il comportamento osservabile dell'autenticazione
 * (esiti, messaggi di log, sessioni) prima e dopo il refactoring a Strategy.
 * Non richiedono un server LDAP: coprono le modalita' `local`, `ldap` e `hybrid`
 * con LDAP non configurato (nessuna variabile LDAP_* nell'ambiente).
 */

const AUTH_ENV_KEYS = [
    'AUTH_MODE', 'AUTH_TOKEN_TTL_MS',
    'LOCAL_ADMIN_USER', 'LOCAL_ADMIN_PASSWORD', 'LOCAL_READONLY_USER', 'LOCAL_READONLY_PASSWORD',
    'LDAP_URL', 'LDAP_SERVER', 'LDAP_PORT', 'LDAP_BASE_DN', 'LDAP_USE_TLS', 'LDAP_DEBUG'
];

let savedEnv: Record<string, string | undefined> = {};

function setEnv(values: Record<string, string | undefined>) {
    for (const [key, value] of Object.entries(values)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
}

function capturedLogs(): string[] {
    const calls = (console.log as unknown as ReturnType<typeof mock.fn>).mock.calls;
    return calls.map(call => String(call.arguments[0]));
}

beforeEach(() => {
    savedEnv = Object.fromEntries(AUTH_ENV_KEYS.map(key => [key, process.env[key]]));
    setEnv(Object.fromEntries(AUTH_ENV_KEYS.map(key => [key, undefined])));
    mock.method(console, 'log', () => undefined);
    mock.method(console, 'error', () => undefined);
});

afterEach(() => {
    mock.restoreAll();
    setEnv(savedEnv);
});

describe('authenticateLocalUser', () => {
    it('accetta admin e readonly con password configurate, normalizzando lo username', () => {
        setEnv({ LOCAL_ADMIN_PASSWORD: 'adm-secret', LOCAL_READONLY_PASSWORD: 'ro-secret' });
        assert.deepEqual(authenticateLocalUser('  socinfraadm ', 'adm-secret'), { username: 'SOCINFRAADM', role: 'admin' });
        assert.deepEqual(authenticateLocalUser('SocInfraRead', 'ro-secret'), { username: 'SOCINFRAREAD', role: 'readonly' });
    });

    it('rispetta i nomi utente personalizzati', () => {
        setEnv({ LOCAL_ADMIN_USER: 'ops-admin', LOCAL_ADMIN_PASSWORD: 'pw' });
        assert.deepEqual(authenticateLocalUser('OPS-ADMIN', 'pw'), { username: 'OPS-ADMIN', role: 'admin' });
        assert.equal(authenticateLocalUser('SOCINFRAADM', 'pw'), null);
    });

    it('[negativo] rifiuta password errata, vuota o con spazi aggiuntivi', () => {
        setEnv({ LOCAL_ADMIN_PASSWORD: 'adm-secret' });
        assert.equal(authenticateLocalUser('SOCINFRAADM', 'wrong'), null);
        assert.equal(authenticateLocalUser('SOCINFRAADM', ''), null);
        assert.equal(authenticateLocalUser('SOCINFRAADM', 'adm-secret '), null);
    });

    it('[negativo] un account locale senza password configurata (o solo spazi) e\' disabilitato', () => {
        setEnv({ LOCAL_ADMIN_PASSWORD: undefined, LOCAL_READONLY_PASSWORD: '   ' });
        assert.equal(authenticateLocalUser('SOCINFRAADM', ''), null);
        assert.equal(authenticateLocalUser('SOCINFRAREAD', '   '), null);
        assert.equal(authenticateLocalUser('SOCINFRAREAD', ''), null);
    });

    it('[negativo] le credenziali admin non aprono l\'account readonly e viceversa', () => {
        setEnv({ LOCAL_ADMIN_PASSWORD: 'adm-secret', LOCAL_READONLY_PASSWORD: 'ro-secret' });
        assert.equal(authenticateLocalUser('SOCINFRAREAD', 'adm-secret'), null);
        assert.equal(authenticateLocalUser('SOCINFRAADM', 'ro-secret'), null);
    });
});

describe('authenticateUser (modalita\' senza LDAP configurato)', () => {
    it('AUTH_MODE=local usa solo le credenziali locali e logga il tentativo', async () => {
        setEnv({ AUTH_MODE: 'local', LOCAL_ADMIN_PASSWORD: 'adm-secret' });
        const user = await authenticateUser(' SOCINFRAADM ', 'adm-secret');
        assert.deepEqual(user, { username: 'SOCINFRAADM', role: 'admin' });
        assert.deepEqual(capturedLogs(), ['[AUTH] Login attempt for user=SOCINFRAADM mode=local']);
    });

    it('AUTH_MODE=hybrid senza LDAP ricade sulle credenziali locali', async () => {
        setEnv({ AUTH_MODE: 'hybrid', LOCAL_READONLY_PASSWORD: 'ro-secret' });
        const user = await authenticateUser('SOCINFRAREAD', 'ro-secret');
        assert.deepEqual(user, { username: 'SOCINFRAREAD', role: 'readonly' });
        assert.deepEqual(capturedLogs(), [
            '[AUTH] Login attempt for user=SOCINFRAREAD mode=hybrid',
            '[AUTH] LDAP not configured, skipping LDAP authentication',
            '[AUTH] Falling back to local authentication'
        ]);
    });

    it('[negativo] AUTH_MODE=ldap senza LDAP nega l\'accesso anche con credenziali locali valide', async () => {
        setEnv({ AUTH_MODE: 'ldap', LOCAL_ADMIN_PASSWORD: 'adm-secret' });
        const user = await authenticateUser('SOCINFRAADM', 'adm-secret');
        assert.equal(user, null);
        assert.deepEqual(capturedLogs(), [
            '[AUTH] Login attempt for user=SOCINFRAADM mode=ldap',
            '[AUTH] LDAP not configured, skipping LDAP authentication',
            '[AUTH] AUTH_MODE=ldap and LDAP failed: denying access'
        ]);
    });

    it('un AUTH_MODE sconosciuto o assente equivale a hybrid', async () => {
        setEnv({ AUTH_MODE: 'whatever', LOCAL_ADMIN_PASSWORD: 'adm-secret' });
        assert.deepEqual(await authenticateUser('SOCINFRAADM', 'adm-secret'), { username: 'SOCINFRAADM', role: 'admin' });
        assert.equal(capturedLogs()[0], '[AUTH] Login attempt for user=SOCINFRAADM mode=hybrid');

        setEnv({ AUTH_MODE: undefined });
        assert.deepEqual(await authenticateUser('SOCINFRAADM', 'adm-secret'), { username: 'SOCINFRAADM', role: 'admin' });
    });

    it('[negativo] credenziali errate restituiscono null in tutte le modalita\'', async () => {
        setEnv({ LOCAL_ADMIN_PASSWORD: 'adm-secret' });
        for (const mode of ['local', 'hybrid', 'ldap']) {
            setEnv({ AUTH_MODE: mode });
            assert.equal(await authenticateUser('SOCINFRAADM', 'nope'), null, `mode=${mode}`);
        }
    });
});

describe('sessioni', () => {
    it('createSession genera token distinti e casuali e getSession li risolve', () => {
        const a = createSession({ username: 'A', role: 'admin' });
        const b = createSession({ username: 'B', role: 'readonly' });
        assert.notEqual(a.token, b.token);
        assert.match(a.token, /^[0-9a-z]+-[0-9a-f]{32}$/);
        assert.ok(a.expiresAt > Date.now());
        assert.deepEqual(getSession(a.token)?.user, { username: 'A', role: 'admin' });
        assert.deepEqual(getSession(b.token)?.user, { username: 'B', role: 'readonly' });
    });

    it('[negativo] token sconosciuto o revocato non risolve alcuna sessione', () => {
        const s = createSession({ username: 'A', role: 'admin' });
        assert.equal(getSession('token-inesistente'), null);
        revokeSession(s.token);
        assert.equal(getSession(s.token), null);
    });

    it('[negativo] una sessione scaduta viene rifiutata e rimossa', async () => {
        setEnv({ AUTH_TOKEN_TTL_MS: '1' });
        const s = createSession({ username: 'A', role: 'admin' });
        await new Promise(resolve => setTimeout(resolve, 5));
        assert.equal(getSession(s.token), null);
    });

    it('un TTL non valido ricade sul default di 8 ore', () => {
        setEnv({ AUTH_TOKEN_TTL_MS: '-5' });
        const s = createSession({ username: 'A', role: 'admin' });
        const ttl = s.expiresAt - Date.now();
        assert.ok(ttl > 28800000 - 1000 && ttl <= 28800000, `ttl=${ttl}`);
    });
});
