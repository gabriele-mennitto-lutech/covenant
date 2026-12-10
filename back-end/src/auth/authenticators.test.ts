import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
    AuthMode,
    FallbackAuthenticator,
    LdapAuthenticator,
    LdapGateway,
    LocalAuthenticator,
    authenticateUser,
    createAuthenticator,
    resolveAuthMode
} from './authenticators';

/** Gateway LDAP finto: nessuna connessione di rete, esito programmabile. */
function fakeLdap(result: 'admin' | 'readonly' | 'none' | 'error', configured = true): LdapGateway & { calls: string[] } {
    const calls: string[] = [];
    return {
        calls,
        isConfigured: () => configured,
        async authenticate(username: string) {
            calls.push(username);
            if (result === 'error') throw new Error('ECONNREFUSED');
            if (result === 'none') return null;
            return { username: 'LDAPUSER', role: result };
        }
    };
}

const localEnv = { LOCAL_ADMIN_PASSWORD: 'adm-secret', LOCAL_READONLY_PASSWORD: 'ro-secret' };

let logs: string[] = [];
const log = (message: string) => { logs.push(message); };

beforeEach(() => {
    logs = [];
    mock.method(console, 'error', () => undefined);
});

afterEach(() => {
    mock.restoreAll();
});

describe('resolveAuthMode', () => {
    it('accetta local/ldap/hybrid ignorando maiuscole e spazi; altrimenti hybrid', () => {
        assert.equal(resolveAuthMode({ AUTH_MODE: ' LDAP ' }), 'ldap');
        assert.equal(resolveAuthMode({ AUTH_MODE: 'Local' }), 'local');
        assert.equal(resolveAuthMode({ AUTH_MODE: 'hybrid' }), 'hybrid');
        assert.equal(resolveAuthMode({ AUTH_MODE: 'sso' }), 'hybrid');
        assert.equal(resolveAuthMode({}), 'hybrid');
    });
});

describe('LdapAuthenticator', () => {
    it('mappa l\'utente LDAP in AppUser e logga il successo', async () => {
        const ldap = fakeLdap('admin');
        const user = await new LdapAuthenticator(ldap, log).authenticate('mario', 'pw');
        assert.deepEqual(user, { username: 'LDAPUSER', role: 'admin' });
        assert.deepEqual(ldap.calls, ['mario']);
        assert.deepEqual(logs, ['[AUTH] LDAP success user=LDAPUSER role=admin']);
    });

    it('[negativo] LDAP non configurato: nessuna chiamata di rete, esito null', async () => {
        const ldap = fakeLdap('admin', false);
        assert.equal(await new LdapAuthenticator(ldap, log).authenticate('mario', 'pw'), null);
        assert.deepEqual(ldap.calls, []);
        assert.deepEqual(logs, ['[AUTH] LDAP not configured, skipping LDAP authentication']);
    });

    it('[negativo] utente non riconosciuto da LDAP: null', async () => {
        assert.equal(await new LdapAuthenticator(fakeLdap('none'), log).authenticate('mario', 'pw'), null);
        assert.deepEqual(logs, ['[AUTH] LDAP auth returned no user']);
    });

    it('[negativo] errore di rete LDAP: null senza propagare l\'eccezione', async () => {
        assert.equal(await new LdapAuthenticator(fakeLdap('error'), log).authenticate('mario', 'pw'), null);
        const errorCalls = (console.error as unknown as ReturnType<typeof mock.fn>).mock.calls;
        assert.equal(errorCalls.length, 1);
        assert.equal(errorCalls[0].arguments[0], 'LDAP authentication error:');
    });
});

describe('FallbackAuthenticator', () => {
    it('usa il risultato della strategia primaria senza interpellare il fallback', async () => {
        const fallback = new LocalAuthenticator(localEnv);
        const spy = mock.method(fallback, 'authenticate');
        const auth = new FallbackAuthenticator(new LdapAuthenticator(fakeLdap('readonly'), log), fallback, 'fallback!', log);
        assert.deepEqual(await auth.authenticate('x', 'y'), { username: 'LDAPUSER', role: 'readonly' });
        assert.equal(spy.mock.callCount(), 0);
        assert.equal(auth.name, 'ldap+local');
    });

    it('passa al fallback loggando il messaggio configurato', async () => {
        const auth = new FallbackAuthenticator(new LdapAuthenticator(fakeLdap('none'), log), new LocalAuthenticator(localEnv), 'fallback!', log);
        assert.deepEqual(await auth.authenticate('SOCINFRAADM', 'adm-secret'), { username: 'SOCINFRAADM', role: 'admin' });
        assert.deepEqual(logs, ['[AUTH] LDAP auth returned no user', 'fallback!']);
    });

    it('[negativo] senza fallback nega l\'accesso', async () => {
        const auth = new FallbackAuthenticator(new LdapAuthenticator(fakeLdap('error'), log), null, 'deny!', log);
        assert.equal(await auth.authenticate('SOCINFRAADM', 'adm-secret'), null);
        assert.deepEqual(logs, ['deny!']);
        assert.equal(auth.name, 'ldap-only');
    });
});

describe('createAuthenticator / authenticateUser per modalita\'', () => {
    const cases: { mode: AuthMode; ldap: 'admin' | 'none' | 'error'; expected: string | null; description: string }[] = [
        { mode: 'local', ldap: 'admin', expected: 'SOCINFRAADM', description: 'local ignora LDAP anche se risponderebbe' },
        { mode: 'ldap', ldap: 'admin', expected: 'LDAPUSER', description: 'ldap usa LDAP' },
        { mode: 'ldap', ldap: 'none', expected: null, description: '[negativo] ldap nega se LDAP non riconosce l\'utente, anche con credenziali locali valide' },
        { mode: 'ldap', ldap: 'error', expected: null, description: '[negativo] ldap nega se LDAP e\' irraggiungibile: nessun fallback silenzioso' },
        { mode: 'hybrid', ldap: 'admin', expected: 'LDAPUSER', description: 'hybrid preferisce LDAP' },
        { mode: 'hybrid', ldap: 'none', expected: 'SOCINFRAADM', description: 'hybrid ricade sul locale se LDAP non riconosce l\'utente' },
        { mode: 'hybrid', ldap: 'error', expected: 'SOCINFRAADM', description: 'hybrid ricade sul locale se LDAP e\' irraggiungibile' }
    ];

    for (const c of cases) {
        it(`${c.mode}: ${c.description}`, async () => {
            const ldap = fakeLdap(c.ldap);
            const user = await createAuthenticator(c.mode, { env: localEnv, ldap, log }).authenticate('SOCINFRAADM', 'adm-secret');
            assert.equal(user?.username ?? null, c.expected);
            assert.equal(ldap.calls.length, c.mode === 'local' ? 0 : 1);
        });
    }

    it('authenticateUser legge AUTH_MODE dall\'env iniettato e logga il tentativo con lo username ripulito', async () => {
        const user = await authenticateUser('  mario ', 'pw', { env: { AUTH_MODE: 'ldap' }, ldap: fakeLdap('readonly'), log });
        assert.deepEqual(user, { username: 'LDAPUSER', role: 'readonly' });
        assert.deepEqual(logs, ['[AUTH] Login attempt for user=mario mode=ldap', '[AUTH] LDAP success user=LDAPUSER role=readonly']);
    });

    it('[negativo] in hybrid con LDAP irraggiungibile le credenziali locali errate restano rifiutate', async () => {
        const user = await authenticateUser('SOCINFRAADM', 'wrong', { env: { AUTH_MODE: 'hybrid', ...localEnv }, ldap: fakeLdap('error'), log });
        assert.equal(user, null);
        assert.deepEqual(logs, ['[AUTH] Login attempt for user=SOCINFRAADM mode=hybrid', '[AUTH] Falling back to local authentication']);
    });
});
