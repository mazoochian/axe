import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ConnectionService } from '../core/connection.service';
import { ThemeService, type ThemePreference } from '../core/theme.service';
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
  { to: '/settings', label: 'Settings', icon: 'settings', exact: false },
] as const;

const THEME_CYCLE: ThemePreference[] = ['system', 'light', 'dark'];
const THEME_ICON: Record<ThemePreference, string> = { system: 'monitor', light: 'sun', dark: 'moon' };
const THEME_LABEL: Record<ThemePreference, string> = {
  system: 'Theme: System — click to switch to Light',
  light: 'Theme: Light — click to switch to Dark',
  dark: 'Theme: Dark — click to switch to System',
};

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, IconComponent, ToastHostComponent, ConnectComponent],
  templateUrl: './shell.html',
})
export class ShellComponent {
  connection = inject(ConnectionService);
  private theme = inject(ThemeService);
  nav = NAV;

  hostLabel = computed(() => this.connection.conn()?.baseUrl.replace(/^https?:\/\//, '') ?? '');

  themeIcon = computed(() => THEME_ICON[this.theme.preference()]);
  themeLabel = computed(() => THEME_LABEL[this.theme.preference()]);

  cycleTheme() {
    const idx = THEME_CYCLE.indexOf(this.theme.preference());
    this.theme.setPreference(THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]);
  }

  disconnect() {
    this.connection.disconnect();
  }
}
