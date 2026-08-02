import { Component, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ConnectionService } from '../core/connection.service';
import { IconComponent } from '../shared/icon';
import { ToastHostComponent } from '../shared/toast-host';
import { ConnectComponent } from '../features/connect/connect';

const NAV = [
  { to: '/', label: 'Dashboard', icon: 'layout-dashboard', exact: true },
  { to: '/users', label: 'Users', icon: 'users', exact: false },
  { to: '/rooms', label: 'Rooms', icon: 'door-closed', exact: false },
  { to: '/reports', label: 'Reports', icon: 'flag', exact: false },
  { to: '/media', label: 'Media quarantine', icon: 'shield-alert', exact: false },
  { to: '/notices', label: 'Server notices', icon: 'megaphone', exact: false },
] as const;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ToastHostComponent, ConnectComponent],
  templateUrl: './shell.html',
})
export class ShellComponent {
  connection = inject(ConnectionService);
  nav = NAV;

  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  dark = signal(true);

  hostLabel = computed(() => this.connection.conn()?.baseUrl.replace(/^https?:\/\//, '') ?? '');

  constructor() {
    if (this.isBrowser) {
      afterNextRender(() => {
        const stored = window.localStorage.getItem('axe.theme');
        const isDark = stored !== 'light';
        this.dark.set(isDark);
        document.documentElement.classList.toggle('dark', isDark);
      });
    }
  }

  toggleTheme() {
    const next = !this.dark();
    this.dark.set(next);
    document.documentElement.classList.toggle('dark', next);
    window.localStorage.setItem('axe.theme', next ? 'dark' : 'light');
  }

  disconnect() {
    this.connection.disconnect();
  }
}
