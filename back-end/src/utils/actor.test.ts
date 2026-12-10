import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Request } from 'express';
import { SYSTEM_ACTOR, actorHeaders, actorOf } from './actor';

function reqWith(user?: { username: string; role: 'admin' | 'readonly' }): Request {
    return { user } as unknown as Request;
}

describe('actorOf / actorHeaders', () => {
    it('usa lo username della sessione', () => {
        const req = reqWith({ username: 'MARIO', role: 'admin' });
        assert.equal(actorOf(req), 'MARIO');
        assert.deepEqual(actorHeaders(req), { 'X-Actor': 'MARIO' });
    });

    it('ricade su "system" senza sessione o con username vuoto', () => {
        assert.equal(actorOf(reqWith()), SYSTEM_ACTOR);
        assert.equal(actorOf(reqWith({ username: '', role: 'readonly' })), SYSTEM_ACTOR);
        assert.deepEqual(actorHeaders(reqWith()), { 'X-Actor': 'system' });
    });
});
