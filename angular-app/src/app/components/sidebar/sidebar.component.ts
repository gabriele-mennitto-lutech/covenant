import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { FEATURE_FLAGS } from '../../features';

/** Componente/Servizio SidebarComponent */
@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './sidebar.component.html',
  styleUrl: './sidebar.component.css'
})
export class SidebarComponent {
  /** Proprietà isCollapsed */
    isCollapsed: boolean = false;
  /** Voce «Qualità dati» visibile solo con il feature flag attivo */
    readonly showDataQuality = FEATURE_FLAGS.dataQuality;

  /** Metodo toggleSidebar */
    toggleSidebar() {
    this.isCollapsed = !this.isCollapsed;
  }
}
