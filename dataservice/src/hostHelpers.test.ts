import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildHostInsertColumns, mergeOverrides, pickWritableHostFields, processOSUpdate, splitLastToken } from './hostHelpers';

describe('splitLastToken', () => {
    it('separa nome e ultimo token', () => {
        assert.deepEqual(splitLastToken('Windows Server 2022'), { name: 'Windows Server', token: '2022' });
        assert.deepEqual(splitLastToken('Windows  11'), { name: 'Windows', token: '11' });
    });

    it('[negativo] stringhe vuote, con spazio finale o con un solo token non vengono spezzate', () => {
        assert.equal(splitLastToken(''), null);
        assert.equal(splitLastToken('Windows '), null);
        assert.equal(splitLastToken('Windows'), null);
    });
});

describe('processOSUpdate', () => {
    it('scompone famiglia e versione Windows', () => {
        const h: Record<string, unknown> = { os: 'Windows Server 2019' };
        processOSUpdate(h);
        assert.deepEqual(h, { os: 'Windows Server', os_major: 2019, os_minor: '0' });
        const c: Record<string, unknown> = { os: 'Windows 10.1' };
        processOSUpdate(c);
        assert.deepEqual(c, { os: 'Windows', os_major: 10, os_minor: '1' });
    });

    it('testi senza versione numerica restano integrali con versione 0', () => {
        const h: Record<string, unknown> = { os: 'Appliance' };
        processOSUpdate(h);
        assert.deepEqual(h, { os: 'Appliance', os_major: 0, os_minor: '0' });
    });

    it('non tocca il payload se os non e\' presente', () => {
        const h: Record<string, unknown> = { note: 'x' };
        processOSUpdate(h);
        assert.deepEqual(h, { note: 'x' });
    });
});

describe('pickWritableHostFields / buildHostInsertColumns / mergeOverrides', () => {
    it('[negativo] esclude id e colonne sconosciute (anche se somigliano a SQL)', () => {
        const picked = pickWritableHostFields({ id: 5, hostname: 'srv-1', 'hostname = 1 --': 'x', password: 'no', note: 'n' });
        assert.deepEqual(picked, { hostname: 'srv-1', note: 'n' });
        assert.deepEqual(pickWritableHostFields(null), {});
    });

    it('buildHostInsertColumns converte i booleani in 0/1 e registra le colonne in manual_overrides', () => {
        const built = buildHostInsertColumns({ hostname: 'srv-1', appliance: true, os_major: 2022 });
        assert.deepEqual(built.keys, ['hostname', 'appliance', 'os_major', 'manual_overrides']);
        assert.deepEqual(built.placeholders, ['?', '?', '?', '?']);
        assert.deepEqual(built.values, ['srv-1', 1, 2022, JSON.stringify(['hostname', 'appliance'])]);
    });

    it('mergeOverrides unisce le colonne note e scarta JSON corrotto o colonne inesistenti', () => {
        assert.deepEqual(mergeOverrides({ manual_overrides: '["note","not_a_column"]' }, ['zona', 'note']), ['note', 'zona']);
        assert.deepEqual(mergeOverrides({ manual_overrides: '{bad json' }, ['zona']), ['zona']);
        assert.deepEqual(mergeOverrides(null, []), []);
    });
});
