/**
 * Converte un parametro di rotta (`req.params.id`) in un intero positivo.
 * Accetta soltanto cifre: valori come `1/../../hosts/5` (inviati come `1%2F..%2F..%2Fhosts%2F5`),
 * `-1`, `1.5` o `abc` restituiscono null e non devono mai essere interpolati in una URL
 * verso il dataservice, dove `..` verrebbe normalizzato in un percorso diverso.
 */
export function parseRouteId(raw: unknown): number | null {
    if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
    const id = Number(raw);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}
