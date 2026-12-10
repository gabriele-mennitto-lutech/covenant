import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DataQualityComponent } from './data-quality.component';
import { BackendService, QualityReport } from '../../services/backend.service';
import { NotificationService } from '../../services/notification.service';
import { FEATURE_FLAGS } from '../../features';
import { routes } from '../../app.routes';
import { SidebarComponent } from '../sidebar/sidebar.component';

describe('DataQualityComponent', () => {
  let backend: jasmine.SpyObj<BackendService>;
  let notif: jasmine.SpyObj<NotificationService>;
  let fixture: ComponentFixture<DataQualityComponent>;
  const report: QualityReport = {
    generatedAt: '2026-12-10T10:00:00.000Z',
    scope: { hosts: 3, activeHosts: 2, services: 1, sites: 1 },
    summary: { alta: 2, media: 0, bassa: 1, total: 3, compliantHosts: 1, compliancePercent: 50 },
    checks: [
      { id: 'host_senza_servizio', title: 'Host senza servizio', severity: 'alta', type: 'host', description: 'Host attivo con il campo «servizio» vuoto',
        count: 101, items: [{ id: 7, label: 'srv-007', context: 'PRODUZIONE', detail: 'Campo «servizio» vuoto' }], truncated: true },
      { id: 'sito_host_non_censito', title: 'Sito con host non censito', severity: 'alta', type: 'sito', description: 'Hostname assente',
        count: 1, items: [{ id: 3, label: 'VIP-INTRA', context: 'INTRANET', detail: 'srv-999' }], truncated: false },
      { id: 'servizio_senza_host', title: 'Servizio senza host attivi', severity: 'bassa', type: 'servizio', description: 'Servizio orfano',
        count: 1, items: [{ id: 5, label: 'LEGACY', context: 'Dismesso', detail: 'Nessun host attivo' }], truncated: false },
      { id: 'host_senza_locazione', title: 'Host senza locazione', severity: 'media', type: 'host', description: 'Locazione vuota', count: 0, items: [], truncated: false }
    ]
  };
  const text = (selector: string) => Array.from(fixture.nativeElement.querySelectorAll(selector)).map(el => (el as HTMLElement).textContent?.trim());
  const button = (label: string) => Array.from(fixture.nativeElement.querySelectorAll('button')).find(b => (b as HTMLButtonElement).textContent?.trim() === label) as HTMLButtonElement;

  beforeEach(async () => {
    backend = jasmine.createSpyObj<BackendService>('BackendService', ['getQualityReport', 'exportQualityCsv', 'saveBlob']);
    notif = jasmine.createSpyObj<NotificationService>('NotificationService', ['showToast']);
    await TestBed.configureTestingModule({
      imports: [DataQualityComponent],
      providers: [provideRouter([]), { provide: BackendService, useValue: backend }, { provide: NotificationService, useValue: notif }]
    }).compileComponents();
    fixture = TestBed.createComponent(DataQualityComponent);
  });

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows summary, checks sorted by the server and deep links per entity type (AC1, AC2)', async () => {
    backend.getQualityReport.and.resolveTo(report);
    await render();
    expect(fixture.componentInstance.state).toBe('ready');
    expect(text('.card-value')).toEqual(['50%', '2', '0', '1']);
    expect(text('.dq-title')).toEqual(['Host senza servizio', 'Sito con host non censito', 'Servizio senza host attivi', 'Host senza locazione']);
    expect(text('.status-badge')).toEqual(['alta', 'alta', 'bassa', 'nessun rilievo']);
    const links = Array.from(fixture.nativeElement.querySelectorAll('details a')).map(a => (a as HTMLAnchorElement).getAttribute('href'));
    expect(links).toEqual(['/machine/7', '/sites?siteId=3', '/services?serviceId=5']);
    expect(text('details .dq-note')).toContain('Mostrati 1 di 101: l\'export CSV contiene tutti i rilievi.');
    expect(text('details .dq-note')).toContain('Nessun rilievo.');
    expect(button('Esporta CSV').disabled).toBeFalse();
  });

  it('downloads the CSV through the shared helpers and reports failures with a toast (AC4)', async () => {
    backend.getQualityReport.and.resolveTo(report);
    const blob = new Blob(['x']);
    backend.exportQualityCsv.and.resolveTo({ blob, filename: 'qualita-dati-2026-12-10.csv' });
    await render();
    await fixture.componentInstance.exportCsv();
    expect(backend.saveBlob).toHaveBeenCalledWith(blob, 'qualita-dati-2026-12-10.csv');
    backend.exportQualityCsv.and.rejectWith(new Error('boom'));
    await fixture.componentInstance.exportCsv();
    expect(notif.showToast).toHaveBeenCalledWith({ type: 'error', message: jasmine.stringMatching(/export CSV/) });
    expect(fixture.componentInstance.exporting).toBeFalse();
  });

  it('shows an alert with retry on server errors and keeps export disabled (AC5)', async () => {
    backend.getQualityReport.and.rejectWith({ response: { status: 502, data: { error: 'Dataservice unavailable' } } });
    await render();
    expect(fixture.componentInstance.state).toBe('error');
    const alert = fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain('Impossibile generare il report');
    expect(alert.textContent).not.toContain('Dataservice unavailable');
    expect(button('Esporta CSV').disabled).toBeTrue();
    backend.getQualityReport.and.resolveTo(report);
    button('Riprova').click();
    await render();
    expect(fixture.componentInstance.state).toBe('ready');
  });

  it('explains when the back-end flag is off (AC6)', async () => {
    backend.getQualityReport.and.rejectWith({ response: { status: 404 } });
    await render();
    expect(fixture.componentInstance.state).toBe('disabled');
    expect((fixture.nativeElement.querySelector('[role="alert"]') as HTMLElement).textContent).toContain('Funzione disattivata');
  });
});

describe('Data quality feature flag (AC7)', () => {
  it('registers the protected route only when the flag is on', () => {
    const route = routes.find(r => r.path === 'data-quality');
    expect(!!route).toBe(FEATURE_FLAGS.dataQuality);
    expect(route?.component).toBe(DataQualityComponent);
    expect(route?.canActivate?.length).toBe(1);
    expect(routes.at(-1)).toEqual({ path: '**', redirectTo: 'dashboard' });
  });

  it('shows the menu entry only when the flag is on', async () => {
    const original = FEATURE_FLAGS.dataQuality;
    try {
      for (const enabled of [true, false]) {
        FEATURE_FLAGS.dataQuality = enabled;
        TestBed.resetTestingModule();
        await TestBed.configureTestingModule({ imports: [SidebarComponent], providers: [provideRouter([])] }).compileComponents();
        const fixture = TestBed.createComponent(SidebarComponent);
        fixture.detectChanges();
        expect(!!fixture.nativeElement.querySelector('a[href="/data-quality"]')).toBe(enabled, `flag=${enabled}`);
      }
    } finally {
      FEATURE_FLAGS.dataQuality = original;
    }
  });
});
