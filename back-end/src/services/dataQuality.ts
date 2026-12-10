/**
 * Motore dei controlli di qualità dell'inventario: puro (nessun I/O), lineare nel numero di record.
 * Le definizioni verificabili di ogni regola sono in docs/features/data-quality-report.md.
 */
import { isIP } from 'node:net';
import { csvCell } from './cveExport';
import { windowsFamily } from '../utils/windows';

export type QualitySeverity = 'alta' | 'media' | 'bassa';
export type QualityEntity = 'host' | 'servizio' | 'sito' | 'cve';
export interface QualityItem { id: number; label: string; context: string; detail: string }
export interface QualityCheck {
    id: string; title: string; severity: QualitySeverity; type: QualityEntity; description: string;
    count: number; items: QualityItem[]; truncated: boolean;
}
export interface QualityInput { hosts: any[]; services: any[]; sites: any[]; cves: any[]; cvesTotal: number }
export interface QualityReport {
    generatedAt: string;
    scope: { hosts: number; activeHosts: number; services: number; sites: number; cvesInAnalisi: number; cvesTruncated: boolean };
    summary: { alta: number; media: number; bassa: number; total: number; compliantHosts: number; compliancePercent: number };
    checks: QualityCheck[];
}
interface QualityRule extends Omit<QualityCheck, 'count' | 'items' | 'truncated'> { run(ctx: QualityContext): QualityItem[] }

const SEVERITY_RANK: Record<QualitySeverity, number> = { alta: 0, media: 1, bassa: 2 };
const IP_FIELDS = ['ipfe', 'ipmgt', 'ipfe2al'];
const norm = (value: unknown): string => String(value ?? '').trim().toLowerCase();
const blank = (value: unknown): boolean => norm(value) === '';
/** Liste di hostname/IP salvate come testo separato da virgola, punto e virgola o spazi. */
export const splitList = (value: unknown): string[] => String(value ?? '').split(/[,;\s]+/).filter(Boolean);
/** Stessa definizione dell'indice univoco del DB: gli host dismessi/spenti non concorrono ai controlli. */
export const isActiveHost = (host: any): boolean => !/dismess|spent/i.test(String(host?.ambiente ?? ''));

const hostItem = (host: any, detail: string): QualityItem =>
    ({ id: host.id, label: String(host.hostname ?? ''), context: [host.ambiente, host.servizio].filter(Boolean).join(' · '), detail });
const siteItem = (site: any, detail: string): QualityItem =>
    ({ id: site.id, label: String(site.nome_vip || site.url_aliases || `#${site.id}`), context: [site.servizio, site.ambiente].filter(Boolean).join(' · '), detail });

/** Indici costruiti una sola volta per report, così ogni regola resta O(n). */
class QualityContext {
    readonly active: any[];
    readonly activeByHostname = new Map<string, any[]>();
    readonly allHostnames = new Set<string>();
    readonly hostsByIp = new Map<string, Set<number>>();
    readonly services = new Set<string>();
    readonly activeServices = new Set<string>();

    constructor(readonly input: QualityInput) {
        this.active = input.hosts.filter(isActiveHost);
        for (const host of input.hosts) this.allHostnames.add(norm(host.hostname));
        for (const host of this.active) {
            const key = norm(host.hostname);
            this.activeByHostname.set(key, [...(this.activeByHostname.get(key) ?? []), host]);
            this.activeServices.add(norm(host.servizio));
            for (const ip of this.ips(host)) this.hostsByIp.set(ip, (this.hostsByIp.get(ip) ?? new Set()).add(host.id));
        }
        for (const service of input.services) this.services.add(norm(service.servizio));
    }

    ips(host: any): string[] { return [...new Set(IP_FIELDS.flatMap(field => splitList(host[field])))]; }
}

const missingField = (id: string, title: string, severity: QualitySeverity, field: string): QualityRule => ({
    id, title, severity, type: 'host', description: `Host attivo con il campo «${field}» vuoto`,
    run: ctx => ctx.active.filter(host => blank(host[field])).map(host => hostItem(host, `Campo «${field}» vuoto`))
});
/** Una riga per entità con l'elenco dei valori non conformi (vuoto = conforme). */
const perEntity = (rows: any[], toItem: (row: any, detail: string) => QualityItem, offending: (row: any) => string[]): QualityItem[] =>
    rows.flatMap(row => { const bad = offending(row); return bad.length ? [toItem(row, bad.join(', '))] : []; });

export const QUALITY_RULES: QualityRule[] = [
    missingField('host_senza_servizio', 'Host senza servizio', 'alta', 'servizio'),
    missingField('host_senza_riferimento', 'Host senza riferimento (owner)', 'alta', 'riferimento'),
    {
        id: 'host_os_non_classificato', title: 'OS fuori perimetro o non normalizzato', severity: 'alta', type: 'host',
        description: 'Host attivo (non appliance) il cui OS non è riconosciuto come Windows o Windows Server',
        run: ctx => ctx.active.filter(host => !host.appliance && windowsFamily(host.os) === 'Other').map(host => hostItem(host, `OS «${host.os ?? ''}»`))
    },
    {
        id: 'host_hostname_duplicato', title: 'Hostname duplicato tra host attivi', severity: 'alta', type: 'host',
        description: 'Più host attivi con lo stesso hostname (confronto senza maiuscole e spazi), anche in ambienti diversi',
        run: ctx => [...ctx.activeByHostname.values()].filter(group => group.length > 1)
            .flatMap(group => group.map(host => hostItem(host, `Hostname condiviso da ${group.length} host`)))
    },
    missingField('host_senza_applicazione', 'Host senza applicazione', 'media', 'applicazione'),
    missingField('host_senza_locazione', 'Host senza locazione', 'media', 'locazione'),
    missingField('host_senza_manutenzione', 'Host senza manutenzione', 'media', 'manutenzione'),
    {
        id: 'host_servizio_non_censito', title: 'Servizio non censito', severity: 'media', type: 'host',
        description: 'Host attivo con un servizio assente dall\'anagrafica dei servizi',
        run: ctx => ctx.active.filter(host => !blank(host.servizio) && !ctx.services.has(norm(host.servizio)))
            .map(host => hostItem(host, `Servizio «${host.servizio}» non in anagrafica`))
    },
    {
        id: 'host_ip_duplicato', title: 'IP condiviso tra host attivi', severity: 'media', type: 'host',
        description: 'Stesso indirizzo in ipfe/ipmgt/ipfe2al su più host attivi',
        run: ctx => perEntity(ctx.active, hostItem, host => ctx.ips(host).filter(ip => (ctx.hostsByIp.get(ip)?.size ?? 0) > 1))
    },
    {
        id: 'host_ip_non_valido', title: 'IP non valido', severity: 'bassa', type: 'host',
        description: 'Valore in ipfe/ipmgt/ipfe2al che non è un indirizzo IPv4/IPv6 valido',
        run: ctx => perEntity(ctx.active, hostItem, host => ctx.ips(host).filter(ip => isIP(ip) === 0))
    },
    {
        id: 'servizio_senza_host', title: 'Servizio senza host attivi', severity: 'bassa', type: 'servizio',
        description: 'Servizio censito a cui non è associato alcun host attivo',
        run: ctx => ctx.input.services.filter(service => !ctx.activeServices.has(norm(service.servizio)))
            .map(service => ({ id: service.id, label: String(service.servizio ?? ''), context: String(service.stato ?? ''), detail: 'Nessun host attivo' }))
    },
    {
        id: 'sito_host_non_censito', title: 'Sito con host non censito', severity: 'alta', type: 'sito',
        description: 'Hostname in host_reali assente dall\'inventario (anche tra i dismessi)',
        run: ctx => perEntity(ctx.input.sites, siteItem, site => splitList(site.host_reali).filter(name => !ctx.allHostnames.has(norm(name))))
    },
    {
        id: 'sito_host_dismesso', title: 'Sito con host dismesso', severity: 'media', type: 'sito',
        description: 'Hostname in host_reali presente in inventario solo come host dismesso o spento',
        run: ctx => perEntity(ctx.input.sites, siteItem,
            site => splitList(site.host_reali).filter(name => ctx.allHostnames.has(norm(name)) && !ctx.activeByHostname.has(norm(name))))
    },
    {
        id: 'sito_senza_host', title: 'Sito senza host né IP reali', severity: 'bassa', type: 'sito',
        description: 'Sito con host_reali e ip_reali entrambi vuoti',
        run: ctx => ctx.input.sites.filter(site => blank(site.host_reali) && blank(site.ip_reali)).map(site => siteItem(site, 'host_reali e ip_reali vuoti'))
    },
    {
        id: 'cve_in_analisi_incompleta', title: 'CVE in analisi senza score o vendor', severity: 'bassa', type: 'cve',
        description: 'CVE in analisi con score o vendor vuoti (completabili con «Completa da cve-search»)',
        run: ctx => perEntity(ctx.input.cves.filter(cve => cve.stato === 'IN_ANALISI'),
            (cve, detail) => ({ id: cve.id, label: String(cve.cve_id ?? ''), context: String(cve.problem_id ?? ''), detail: `Manca ${detail}` }),
            cve => [cve.score === null || cve.score === undefined ? 'score' : '', blank(cve.vendor) ? 'vendor' : ''].filter(Boolean))
    }
];

/** Esegue tutte le regole; `maxItems` limita i record restituiti per controllo (il conteggio resta completo). */
export function buildQualityReport(input: QualityInput, maxItems = 100): QualityReport {
    const ctx = new QualityContext(input);
    const nonCompliant = new Set<number>();
    const checks = QUALITY_RULES.map(({ run, ...rule }) => {
        const items = run(ctx);
        if (rule.type === 'host' && rule.severity !== 'bassa') items.forEach(item => nonCompliant.add(item.id));
        return { ...rule, count: items.length, items: items.slice(0, maxItems), truncated: items.length > maxItems };
    }).sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.count - a.count);
    const count = (severity: QualitySeverity) => checks.filter(check => check.severity === severity).reduce((sum, check) => sum + check.count, 0);
    const compliantHosts = ctx.active.length - nonCompliant.size;
    return {
        generatedAt: new Date().toISOString(),
        scope: {
            hosts: input.hosts.length, activeHosts: ctx.active.length, services: input.services.length, sites: input.sites.length,
            cvesInAnalisi: input.cvesTotal, cvesTruncated: input.cvesTotal > input.cves.length
        },
        summary: {
            alta: count('alta'), media: count('media'), bassa: count('bassa'), total: count('alta') + count('media') + count('bassa'),
            compliantHosts, compliancePercent: ctx.active.length ? Math.round(compliantHosts / ctx.active.length * 1000) / 10 : 100
        },
        checks
    };
}

export const QUALITY_CSV_HEADERS = ['Controllo', 'Gravità', 'Tipo', 'Id', 'Elemento', 'Contesto', 'Dettaglio'];

/** CSV con separatore ";" e BOM UTF-8 (stesso formato dell'export CVE); una riga per rilievo. */
export function buildQualityCsv(report: QualityReport): string {
    const lines = [QUALITY_CSV_HEADERS.map(csvCell).join(';')];
    for (const check of report.checks) {
        for (const item of check.items) {
            lines.push([check.title, check.severity, check.type, item.id, item.label, item.context, item.detail].map(csvCell).join(';'));
        }
    }
    return `\uFEFF${lines.join('\r\n')}\r\n`;
}
