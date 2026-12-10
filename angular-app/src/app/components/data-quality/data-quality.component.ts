import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MainpageComponent } from '../mainpage/mainpage.component';
import { BackendService, QualityCheck, QualityReport } from '../../services/backend.service';
import { NotificationService } from '../../services/notification.service';

/** Deep link alla scheda dell'elemento non conforme, per tipo di entità */
const ITEM_LINKS: Record<QualityCheck['type'], (id: number) => { cmd: string[]; q: Record<string, number> | null }> = {
  host: id => ({ cmd: ['/machine', String(id)], q: null }),
  servizio: id => ({ cmd: ['/services'], q: { serviceId: id } }),
  sito: id => ({ cmd: ['/sites'], q: { siteId: id } })
};
const BADGE: Record<QualityCheck['severity'], string> = { alta: 'status-error', media: 'status-warn', bassa: 'status-info' };

/** Report «Qualità dati»: controlli di completezza e coerenza dell'inventario con export CSV (docs/features/data-quality-report.md) */
@Component({
  selector: 'app-data-quality',
  standalone: true,
  imports: [CommonModule, RouterLink, MainpageComponent],
  templateUrl: './data-quality.component.html',
  styleUrl: './data-quality.component.css'
})
export class DataQualityComponent implements OnInit {
  state: 'loading' | 'ready' | 'error' | 'disabled' = 'loading';
  report: QualityReport | null = null;
  exporting = false;

  constructor(private readonly backend: BackendService, private readonly notif: NotificationService) { }

  ngOnInit(): void { this.load(); }

  /** Carica (o ricarica) il report; 404 = funzione disattivata sul back-end */
  async load(): Promise<void> {
    this.state = 'loading';
    try {
      this.report = await this.backend.getQualityReport();
      this.state = 'ready';
    } catch (err: any) {
      this.state = err?.response?.status === 404 ? 'disabled' : 'error';
    }
  }

  /** Scarica il CSV completo (tutti i rilievi, non solo quelli mostrati) */
  async exportCsv(): Promise<void> {
    this.exporting = true;
    try {
      const { blob, filename } = await this.backend.exportQualityCsv();
      this.backend.saveBlob(blob, filename);
    } catch {
      this.notif.showToast({ type: 'error', message: 'Errore durante l\'export CSV del report Qualità dati.' });
    } finally {
      this.exporting = false;
    }
  }

  /** `null` se il tipo non è noto al front-end (es. back-end più recente): si mostra il solo testo */
  link(check: QualityCheck, item: { id: number }) { return ITEM_LINKS[check.type]?.(item.id) ?? null; }

  badgeClass(check: QualityCheck): string { return check.count ? BADGE[check.severity] : 'status-ok'; }
}
