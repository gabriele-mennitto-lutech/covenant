import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SITE_WRITABLE_COLUMNS, pickWritableSiteFields } from './siteHelpers';
import { SITE_IMPORT_COLUMNS } from './imports';

describe('pickWritableSiteFields', () => {
    it('mantiene solo le colonne della tabella sites, nell\'ordine del payload', () => {
        const picked = pickWritableSiteFields({ note: 'n', porta: 443, url_aliases: 'a.example', tls_config: 'TLS1.2' });
        assert.deepEqual(Object.keys(picked), ['note', 'porta', 'url_aliases', 'tls_config']);
        assert.equal(picked.porta, 443);
    });

    it('[negativo] scarta chiavi che tenterebbero un\'iniezione negli identificatori SQL', () => {
        const hostile = {
            "note = 'pwned' WHERE 1=1 --": 'x',
            'porta) VALUES (1); DROP TABLE sites; --': 1,
            'id': 99,
            '__proto__': { polluted: true },
            'constructor': 'x',
            'note': 'ok'
        };
        assert.deepEqual(pickWritableSiteFields(hostile), { note: 'ok' });
    });

    it('[negativo] payload non oggetto (array, stringa, null) produce un oggetto vuoto', () => {
        assert.deepEqual(pickWritableSiteFields(['note']), {});
        assert.deepEqual(pickWritableSiteFields('note'), {});
        assert.deepEqual(pickWritableSiteFields(null), {});
        assert.deepEqual(pickWritableSiteFields(undefined), {});
    });

    it('la whitelist delle scritture dirette coincide con quella degli import', () => {
        assert.deepEqual([...SITE_IMPORT_COLUMNS], [...SITE_WRITABLE_COLUMNS]);
        assert.equal(SITE_WRITABLE_COLUMNS.includes('id' as never), false);
    });
});
