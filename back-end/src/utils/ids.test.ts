import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseRouteId } from './ids';

describe('parseRouteId', () => {
    it('accetta interi positivi espressi con sole cifre', () => {
        assert.equal(parseRouteId('1'), 1);
        assert.equal(parseRouteId('42'), 42);
        assert.equal(parseRouteId('007'), 7);
        assert.equal(parseRouteId(String(Number.MAX_SAFE_INTEGER)), Number.MAX_SAFE_INTEGER);
    });

    it('[negativo] rifiuta i tentativi di traversal del percorso interno', () => {
        // valore ottenuto da Express 5 decodificando "1%2F..%2F..%2Fhosts%2F5"
        assert.equal(parseRouteId('1/../../hosts/5'), null);
        assert.equal(parseRouteId('../settings'), null);
        assert.equal(parseRouteId('1?x=1'), null);
        assert.equal(parseRouteId('1#frag'), null);
    });

    it('[negativo] rifiuta zero, negativi, decimali, notazione scientifica, spazi, vuoto e non stringhe', () => {
        for (const value of ['0', '-1', '1.5', '1e3', ' 1', '1 ', '', 'abc', '0x10', '99999999999999999999']) {
            assert.equal(parseRouteId(value), null, JSON.stringify(value));
        }
        assert.equal(parseRouteId(undefined), null);
        assert.equal(parseRouteId(5 as unknown), null);
        assert.equal(parseRouteId(['1'] as unknown), null);
    });
});
