import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQualityCsv, buildQualityReport, QUALITY_CSV_HEADERS, QualityInput, splitList } from './dataQuality';

function host(id: number, overrides: Record<string, unknown> = {}) {
    return {
        id, hostname: `srv-${String(id).padStart(3, '0')}`, ambiente: 'PRODUZIONE', servizio: 'PORTALE', riferimento: 'Team',
        applicazione: 'App', locazione: 'DC1', manutenzione: 'Standard', os: 'Windows Server 2022', appliance: false,
        ipfe: `10.0.${Math.floor(id / 250)}.${id % 250 + 1}`, ipmgt: '', ipfe2al: '', ...overrides
    };
}
const service = (id: number, servizio: string) => ({ id, servizio, stato: 'Attivo' });
const site = (id: number, overrides: Record<string, unknown> = {}) => ({ id, nome_vip: `VIP-${id}`, servizio: 'PORTALE', host_reali: 'srv-001', ip_reali: '10.9.9.9', ...overrides });
function input(partial: Partial<QualityInput> = {}): QualityInput {
    return { hosts: [host(1)], services: [service(1, 'PORTALE')], sites: [site(1)], cves: [], cvesTotal: 0, ...partial };
}
const check = (report: ReturnType<typeof buildQualityReport>, id: string) => {
    const found = report.checks.find(item => item.id === id);
    assert.ok(found, `controllo ${id} assente`);
    return found;
};
const flagged = (report: ReturnType<typeof buildQualityReport>, id: string) => check(report, id).items.map(item => item.id).sort((a, b) => a - b);

test('inventario conforme: nessun rilievo e conformità 100 % (AC3)', () => {
    const report = buildQualityReport(input());
    assert.equal(report.summary.total, 0);
    assert.equal(report.summary.compliancePercent, 100);
    assert.equal(report.summary.compliantHosts, 1);
    assert.equal(report.checks.length, 15);
    assert.ok(report.checks.every(item => item.count === 0 && item.items.length === 0 && item.truncated === false));
    assert.deepEqual(report.scope, { hosts: 1, activeHosts: 1, services: 1, sites: 1, cvesInAnalisi: 0, cvesTruncated: false });
});

test('campi vuoti degli host attivi; i dismessi non concorrono (AC10)', () => {
    const report = buildQualityReport(input({ hosts: [
        host(1, { servizio: ' ', riferimento: null, applicazione: '', locazione: undefined, manutenzione: '' }),
        host(2, { ambiente: 'DISMESSO', servizio: '', riferimento: '', os: 'Linux' }),
        host(3, { ambiente: 'Spento/PRODUZIONE', servizio: '' })
    ] }));
    for (const id of ['host_senza_servizio', 'host_senza_riferimento', 'host_senza_applicazione', 'host_senza_locazione', 'host_senza_manutenzione']) {
        assert.deepEqual(flagged(report, id), [1], id);
    }
    assert.equal(report.scope.activeHosts, 1);
    assert.equal(report.summary.compliancePercent, 0);
    assert.equal(check(report, 'host_senza_servizio').items[0].detail, 'Campo «servizio» vuoto');
});

test('OS fuori perimetro: appliance esclusi, client Windows e Windows Server riconosciuti', () => {
    const report = buildQualityReport(input({ hosts: [
        host(1, { os: 'Windows 11' }), host(2, { os: 'Microsoft Windows Server 2019' }), host(3, { os: 'Ubuntu 22.04' }),
        host(4, { os: 'FortiOS', appliance: true }), host(5, { os: null })
    ] }));
    assert.deepEqual(flagged(report, 'host_os_non_classificato'), [3, 5]);
    assert.equal(check(report, 'host_os_non_classificato').items[0].detail, 'OS «Ubuntu 22.04»');
});

test('hostname duplicato tra attivi senza maiuscole/spazi, anche in ambienti diversi (AC11)', () => {
    const report = buildQualityReport(input({ hosts: [
        host(1, { hostname: 'SRV-010' }), host(2, { hostname: 'srv-010 ', ambiente: 'COLLAUDO' }),
        host(3, { hostname: 'srv-010', ambiente: 'DISMESSO' }), host(4, { hostname: 'srv-011' })
    ] }));
    assert.deepEqual(flagged(report, 'host_hostname_duplicato'), [1, 2]);
    assert.equal(check(report, 'host_hostname_duplicato').items[0].detail, 'Hostname condiviso da 2 host');
});

test('servizio non censito, servizio senza host attivi e confronto normalizzato', () => {
    const report = buildQualityReport(input({
        hosts: [host(1, { servizio: ' portale ' }), host(2, { servizio: 'FANTASMA' }), host(3, { servizio: 'LEGACY', ambiente: 'DISMESSO' })],
        services: [service(1, 'PORTALE'), service(2, 'LEGACY')]
    }));
    assert.deepEqual(flagged(report, 'host_servizio_non_censito'), [2]);
    assert.deepEqual(flagged(report, 'servizio_senza_host'), [2]);
    assert.equal(check(report, 'servizio_senza_host').items[0].label, 'LEGACY');
});

test('IP condivisi (una riga per host, elenco IP) e IP non validi su liste miste', () => {
    const report = buildQualityReport(input({ hosts: [
        host(1, { ipfe: '10.1.1.1', ipmgt: '10.1.1.1' }), host(2, { ipfe: '10.1.1.1; 10.1.1.2', ipfe2al: 'fe80::1' }),
        host(3, { ipfe: '10.1.1.2,999.1.1.1 abc', ipmgt: 'fe80::1' }), host(4, { ipfe: '10.1.1.1', ambiente: 'DISMESSO' })
    ] }));
    assert.deepEqual(flagged(report, 'host_ip_duplicato'), [1, 2, 3]);
    assert.equal(check(report, 'host_ip_duplicato').items[1].detail, '10.1.1.1, 10.1.1.2, fe80::1');
    assert.deepEqual(flagged(report, 'host_ip_non_valido'), [3]);
    assert.equal(check(report, 'host_ip_non_valido').items[0].detail, '999.1.1.1, abc');
    assert.deepEqual(splitList(' a, b;c  d '), ['a', 'b', 'c', 'd']);
});

test('siti: host non censito, host dismesso, sito vuoto', () => {
    const report = buildQualityReport(input({
        hosts: [host(1), host(2, { ambiente: 'DISMESSO' })],
        sites: [
            site(1, { host_reali: 'srv-001, SRV-999' }), site(2, { host_reali: 'srv-002;srv-001', nome_vip: '', url_aliases: 'intra.example.it' }),
            site(3, { host_reali: null, ip_reali: ' ' }), site(4, { host_reali: '', ip_reali: '10.0.0.1' })
        ]
    }));
    assert.deepEqual(flagged(report, 'sito_host_non_censito'), [1]);
    assert.equal(check(report, 'sito_host_non_censito').items[0].detail, 'SRV-999');
    assert.deepEqual(flagged(report, 'sito_host_dismesso'), [2]);
    assert.equal(check(report, 'sito_host_dismesso').items[0].label, 'intra.example.it');
    assert.deepEqual(flagged(report, 'sito_senza_host'), [3]);
});

test('CVE in analisi incomplete e flag di troncamento della paginazione', () => {
    const cves = [
        { id: 1, cve_id: 'CVE-2024-0001', problem_id: 'PRB1', stato: 'IN_ANALISI', score: null, vendor: '' },
        { id: 2, cve_id: 'CVE-2024-0002', stato: 'IN_ANALISI', score: 9.8, vendor: null },
        { id: 3, cve_id: 'CVE-2024-0003', stato: 'IN_ANALISI', score: 0, vendor: 'Microsoft' },
        { id: 4, cve_id: 'CVE-2024-0004', stato: 'ARCHIVIATA', score: null, vendor: null }
    ];
    const report = buildQualityReport(input({ cves, cvesTotal: 1200 }));
    assert.deepEqual(flagged(report, 'cve_in_analisi_incompleta'), [1, 2]);
    assert.deepEqual(check(report, 'cve_in_analisi_incompleta').items.map(item => item.detail), ['Manca score, vendor', 'Manca vendor']);
    assert.equal(report.scope.cvesTruncated, true);
    assert.equal(report.scope.cvesInAnalisi, 1200);
});

test('riepilogo per gravità, indice di conformità (solo alta/media host) e ordinamento dei controlli', () => {
    const report = buildQualityReport(input({
        hosts: [host(1, { servizio: '' }), host(2, { ipfe: 'non-ip' }), host(3, { locazione: '' }), host(4)],
        sites: [site(1, { host_reali: 'nessuno' })]
    }));
    assert.deepEqual(report.summary, { alta: 2, media: 1, bassa: 1, total: 4, compliantHosts: 2, compliancePercent: 50 });
    const severities = report.checks.map(item => item.severity);
    assert.deepEqual(severities, [...severities].sort((a, b) => ({ alta: 0, media: 1, bassa: 2 })[a] - ({ alta: 0, media: 1, bassa: 2 })[b]));
    assert.equal(report.checks[0].id, 'host_senza_servizio');
});

test('maxItems tronca gli items ma non il conteggio (AC2)', () => {
    const hosts = Array.from({ length: 7 }, (_, index) => host(index + 1, { riferimento: '' }));
    const report = buildQualityReport(input({ hosts }), 3);
    const result = check(report, 'host_senza_riferimento');
    assert.equal(result.count, 7);
    assert.equal(result.items.length, 3);
    assert.equal(result.truncated, true);
    assert.equal(buildQualityReport(input({ hosts }), Number.POSITIVE_INFINITY).checks.find(item => item.id === 'host_senza_riferimento')?.items.length, 7);
});

test('CSV: BOM, intestazioni, separatore ";", quoting e protezione formule (AC4)', () => {
    const report = buildQualityReport(input({ hosts: [host(1, { hostname: '=HYPERLINK("x")', servizio: '', ambiente: 'PROD; A' })] }), Number.POSITIVE_INFINITY);
    const csv = buildQualityCsv(report);
    assert.ok(csv.startsWith('\uFEFF'));
    const lines = csv.slice(1).split('\r\n');
    assert.equal(lines[0], QUALITY_CSV_HEADERS.join(';'));
    assert.equal(lines[1], `Host senza servizio;alta;host;1;"'=HYPERLINK(""x"")";"PROD; A";Campo «servizio» vuoto`);
    assert.equal(lines.at(-1), '');
});

test('20 000 host, 500 servizi e 2 000 siti in meno di 2 secondi (AC12)', () => {
    const hosts = Array.from({ length: 20000 }, (_, index) => host(index + 1, {
        hostname: `h-${index % 19990}`, servizio: `S${index % 600}`, ipfe: `10.${Math.floor(index / 65536)}.${Math.floor(index / 256) % 256}.${index % 256}`,
        os: index % 7 === 0 ? 'Linux' : 'Windows Server 2016', riferimento: index % 5 === 0 ? '' : 'Team'
    }));
    const services = Array.from({ length: 500 }, (_, index) => service(index + 1, `S${index}`));
    const sites = Array.from({ length: 2000 }, (_, index) => site(index + 1, { host_reali: `h-${index}, h-${index + 1}, x-${index}` }));
    const started = performance.now();
    const report = buildQualityReport(input({ hosts, services, sites }));
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 2000, `report in ${elapsed.toFixed(0)} ms`);
    assert.equal(report.scope.activeHosts, 20000);
    assert.equal(check(report, 'host_hostname_duplicato').count, 20);
    assert.equal(check(report, 'sito_host_non_censito').count, 2000);
    assert.ok(report.checks.every(item => item.items.length <= 100));
});
