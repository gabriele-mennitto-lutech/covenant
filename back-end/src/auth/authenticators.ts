import { authenticateLdapUser, isLdapConfigured, LdapAuthenticatedUser } from './ldapAuth';
import { AppUser } from './user';

/**
 * Strategie di autenticazione (pattern Strategy).
 *
 * Ogni strategia risponde alla stessa domanda — "queste credenziali identificano un utente e con quale ruolo?" —
 * e la composizione per `AUTH_MODE` e' decisa in un solo punto (`createAuthenticator`), cosi' la logica di
 * fallback non e' piu' una catena di `if` dentro lo store delle sessioni ed e' verificabile senza un server LDAP
 * (le dipendenze verso ldapAuth e l'ambiente sono iniettabili).
 */
export interface Authenticator {
    /** Nome usato nei log e nei test. */
    readonly name: string;
    authenticate(username: string, password: string): Promise<AppUser | null>;
}

export type AuthMode = 'local' | 'ldap' | 'hybrid';

export const DEFAULT_AUTH_MODE: AuthMode = 'hybrid';

type Env = Record<string, string | undefined>;

/** Funzione di log informativo (default: console.log, come il codice precedente). */
export type AuthLog = (message: string) => void;

const defaultLog: AuthLog = (message) => console.log(message);

function normalizeUsername(username: string): string {
    return String(username || '').trim().toUpperCase();
}

/** Legge `AUTH_MODE` dall'ambiente; valori sconosciuti o assenti equivalgono a `hybrid`. */
export function resolveAuthMode(env: Env = process.env): AuthMode {
    const raw = String(env.AUTH_MODE || DEFAULT_AUTH_MODE).trim().toLowerCase();
    if (raw === 'local' || raw === 'ldap' || raw === 'hybrid') {
        return raw;
    }
    return DEFAULT_AUTH_MODE;
}

/**
 * Account locali definiti da variabili d'ambiente. Un account senza password configurata
 * (vuota o solo spazi) e' disabilitato: non esistono password predefinite.
 */
export class LocalAuthenticator implements Authenticator {
    readonly name = 'local';

    constructor(private readonly env: Env = process.env) {}

    authenticate(username: string, password: string): Promise<AppUser | null> {
        return Promise.resolve(this.authenticateSync(username, password));
    }

    authenticateSync(username: string, password: string): AppUser | null {
        const inputUser = normalizeUsername(username);

        const adminUser = normalizeUsername(this.env.LOCAL_ADMIN_USER || 'SOCINFRAADM');
        const adminPass = String(this.env.LOCAL_ADMIN_PASSWORD || '');

        const readUser = normalizeUsername(this.env.LOCAL_READONLY_USER || 'SOCINFRAREAD');
        const readPass = String(this.env.LOCAL_READONLY_PASSWORD || '');

        if (adminPass.trim().length > 0 && inputUser === adminUser && password === adminPass) {
            return { username: adminUser, role: 'admin' };
        }

        if (readPass.trim().length > 0 && inputUser === readUser && password === readPass) {
            return { username: readUser, role: 'readonly' };
        }

        return null;
    }
}

export interface LdapGateway {
    isConfigured(): boolean;
    authenticate(username: string, password: string): Promise<LdapAuthenticatedUser | null>;
}

const realLdapGateway: LdapGateway = {
    isConfigured: isLdapConfigured,
    authenticate: authenticateLdapUser
};

/**
 * Autenticazione LDAP/AD. Restituisce null (mai un'eccezione) se LDAP non e' configurato,
 * se l'utente non viene riconosciuto o se il server e' irraggiungibile.
 */
export class LdapAuthenticator implements Authenticator {
    readonly name = 'ldap';

    constructor(
        private readonly ldap: LdapGateway = realLdapGateway,
        private readonly log: AuthLog = defaultLog
    ) {}

    async authenticate(username: string, password: string): Promise<AppUser | null> {
        if (!this.ldap.isConfigured()) {
            this.log('[AUTH] LDAP not configured, skipping LDAP authentication');
            return null;
        }
        try {
            const ldapUser = await this.ldap.authenticate(username, password);
            if (ldapUser) {
                this.log(`[AUTH] LDAP success user=${ldapUser.username} role=${ldapUser.role}`);
                return { username: ldapUser.username, role: ldapUser.role };
            }
            this.log('[AUTH] LDAP auth returned no user');
        } catch (err) {
            console.error('LDAP authentication error:', err);
        }
        return null;
    }
}

/**
 * Strategia composta: prova `primary`; se non riconosce l'utente passa a `fallback`
 * (modalita' `hybrid`) oppure nega l'accesso se `fallback` e' assente (modalita' `ldap`).
 */
export class FallbackAuthenticator implements Authenticator {
    readonly name: string;

    constructor(
        private readonly primary: Authenticator,
        private readonly fallback: Authenticator | null,
        private readonly onFallbackMessage: string,
        private readonly log: AuthLog = defaultLog
    ) {
        this.name = fallback ? `${primary.name}+${fallback.name}` : `${primary.name}-only`;
    }

    async authenticate(username: string, password: string): Promise<AppUser | null> {
        const user = await this.primary.authenticate(username, password);
        if (user) return user;

        this.log(this.onFallbackMessage);
        return this.fallback ? this.fallback.authenticate(username, password) : null;
    }
}

export interface AuthenticatorDeps {
    env?: Env;
    ldap?: LdapGateway;
    log?: AuthLog;
}

/** Compone la strategia corrispondente alla modalita' richiesta. */
export function createAuthenticator(mode: AuthMode, deps: AuthenticatorDeps = {}): Authenticator {
    const env = deps.env ?? process.env;
    const log = deps.log ?? defaultLog;
    const local = new LocalAuthenticator(env);

    switch (mode) {
        case 'local':
            return local;
        case 'ldap':
            return new FallbackAuthenticator(
                new LdapAuthenticator(deps.ldap, log),
                null,
                '[AUTH] AUTH_MODE=ldap and LDAP failed: denying access',
                log
            );
        case 'hybrid':
            return new FallbackAuthenticator(
                new LdapAuthenticator(deps.ldap, log),
                local,
                '[AUTH] Falling back to local authentication',
                log
            );
    }
}

/** Autenticazione con i soli account locali definiti da variabili d'ambiente. */
export function authenticateLocalUser(username: string, password: string): AppUser | null {
    return new LocalAuthenticator().authenticateSync(username, password);
}

/** Punto d'ingresso usato dal login: sceglie la strategia in base ad `AUTH_MODE`. */
export async function authenticateUser(username: string, password: string, deps: AuthenticatorDeps = {}): Promise<AppUser | null> {
    const env = deps.env ?? process.env;
    const log = deps.log ?? defaultLog;
    const mode = resolveAuthMode(env);
    log(`[AUTH] Login attempt for user=${String(username || '').trim()} mode=${mode}`);
    return createAuthenticator(mode, { ...deps, env, log }).authenticate(username, password);
}
