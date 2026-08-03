import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommandPaletteComponent } from '../shared/command-palette';
import { ConnectionService } from '../core/connection.service';
import { DemoService } from '../core/demo/demo.service';
import { ThemeService, type ThemePreference } from '../core/theme.service';
import { ToastService } from '../core/toast.service';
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
  imports: [
    NgTemplateOutlet,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    IconComponent,
    ToastHostComponent,
    ConnectComponent,
    CommandPaletteComponent,
  ],
  templateUrl: './shell.html',
})
export class ShellComponent {
  connection = inject(ConnectionService);
  demo = inject(DemoService);
  private theme = inject(ThemeService);
  private toast = inject(ToastService);
  private router = inject(Router);
  nav = NAV;

  /** Drawer state for the narrow layout. Desktop ignores it entirely —
   * the sidebar there is always present. */
  mobileNavOpen = signal(false);

  private palette = viewChild(CommandPaletteComponent);

  hostLabel = computed(
    () => this.connection.conn()?.baseUrl.replace(/^(https?|demo):\/\//, '') ?? '',
  );

  themeIcon = computed(() => THEME_ICON[this.theme.preference()]);
  themeLabel = computed(() => THEME_LABEL[this.theme.preference()]);

  constructor() {
    // A drawer that survives the navigation it just triggered would cover
    // the page the admin asked for.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.mobileNavOpen.set(false));
  }

  openPalette() {
    this.palette()?.open.set(true);
  }

  cycleTheme() {
    const idx = THEME_CYCLE.indexOf(this.theme.preference());
    this.theme.setPreference(THEME_CYCLE[(idx + 1) % THEME_CYCLE.length]);
  }

  disconnect() {
    this.connection.disconnect();
  }

  /**
   * Re-seed the demo server. Deliberately not a confirm-dialog action:
   * there is nothing real to lose, and the whole point is that an admin
   * can try the destructive buttons (purge, deactivate) and get their
   * sample data back in one click.
   */
  resetDemo() {
    this.demo.reset();
    this.toast.success('Demo data reset');
    // The lists are `resource()`-backed and have no reason to suspect the
    // server changed under them, so a reload has to be forced.
    this.connection.bumpDataVersion();
  }
}
