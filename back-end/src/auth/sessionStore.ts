import { randomBytes } from 'node:crypto';
import { AppUser } from './user';

export type { AppRole, AppUser } from './user';

/**
 * Store in memoria delle sessioni applicative (token -> utente).
 * L'autenticazione delle credenziali e' delegata alle strategie in `authenticators.ts`.
 */
interface SessionRecord {
    token: string;
    user: AppUser;
    expiresAt: number;
}

const sessions = new Map<string, SessionRecord>();

const DEFAULT_TOKEN_TTL_MS = 28800000;

function tokenTtlMs(): number {
    const fromEnv = Number(process.env.AUTH_TOKEN_TTL_MS || String(DEFAULT_TOKEN_TTL_MS));
    if (Number.isFinite(fromEnv) && fromEnv > 0) {
        return fromEnv;
    }
    return DEFAULT_TOKEN_TTL_MS;
}

export function createSession(user: AppUser): SessionRecord {
    const token = `${Date.now().toString(36)}-${randomBytes(16).toString('hex')}`;
    const expiresAt = Date.now() + tokenTtlMs();
    const record: SessionRecord = { token, user, expiresAt };
    sessions.set(token, record);
    return record;
}

export function getSession(token: string): SessionRecord | null {
    const existing = sessions.get(token);
    if (!existing) {
        return null;
    }

    if (existing.expiresAt <= Date.now()) {
        sessions.delete(token);
        return null;
    }

    return existing;
}

export function revokeSession(token: string): void {
    sessions.delete(token);
}
