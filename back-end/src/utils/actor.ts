import { Request } from 'express';

/** Attore usato nell'audit quando la richiesta non ha una sessione (non dovrebbe accadere oltre authMiddleware). */
export const SYSTEM_ACTOR = 'system';

/** Username dell'utente autenticato dalla sessione, altrimenti `system`. */
export function actorOf(req: Request): string {
    return req.user?.username || SYSTEM_ACTOR;
}

/** Header con l'utente che effettua la modifica, propagato al dataservice (es. storico motivo attesa CVE). */
export function actorHeaders(req: Request): Record<string, string> {
    return { 'X-Actor': actorOf(req) };
}
