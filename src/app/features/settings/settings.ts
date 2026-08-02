import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AxeApiService, AxeError, normalizeBaseUrl } from '../../core/axe-api.service';
import { ConnectionService, type HomeserverProfile } from '../../core/connection.service';
import { ThemeService, type ThemePreference } from '../../core/theme.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: string }[] = [
  { value: 'system', label: 'System', icon: 'monitor' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
];

@Component({
  selector: 'app-settings',
  imports: [FormsModule, IconComponent, PageHeaderComponent, ConfirmDialogComponent],
  templateUrl: './settings.html',
})
export class SettingsComponent {
  private api = inject(AxeApiService);
  private toast = inject(ToastService);
  private theme = inject(ThemeService);
  connection = inject(ConnectionService);

  themeOptions = THEME_OPTIONS;
  themePreference = this.theme.preference;

  profiles = this.connection.profiles;
  activeConn = this.connection.conn;

  activeIsSaved = computed(() => {
    const conn = this.activeConn();
    if (!conn) return false;
    return this.profiles().some((p) => p.baseUrl === conn.baseUrl && p.token === conn.token);
  });

  // "Add homeserver" form — lets an admin save a second (or third...)
  // homeserver's credentials without disconnecting from the current one.
  // Validated the same way the initial connect screen validates: a live
  // listUsers(limit:1) probe before trusting the token.
  newLabel = signal('');
  newBaseUrl = signal('');
  newToken = signal('');
  addError = signal<string | null>(null);
  addBusy = signal(false);

  confirmRemove = signal<HomeserverProfile | null>(null);
  removeBusy = signal(false);

  switchBusyId = signal<string | null>(null);
  switchError = signal<string | null>(null);

  setTheme(pref: ThemePreference) {
    this.theme.setPreference(pref);
  }

  saveCurrentConnection() {
    const conn = this.activeConn();
    if (!conn) return;
    this.connection.saveProfile(conn.baseUrl.replace(/^https?:\/\//, ''), conn);
    this.toast.success('Current connection saved');
  }

  async addProfile(e: Event) {
    e.preventDefault();
    this.addError.set(null);
    this.addBusy.set(true);
    const candidate = { baseUrl: normalizeBaseUrl(this.newBaseUrl()), token: this.newToken().trim() };
    try {
      await this.api.listUsers({ limit: 1 }, candidate);
      this.connection.saveProfile(this.newLabel().trim(), candidate);
      this.toast.success('Homeserver saved');
      this.newLabel.set('');
      this.newBaseUrl.set('');
      this.newToken.set('');
    } catch (err) {
      this.addError.set(
        err instanceof AxeError
          ? err.message
          : 'Could not reach the homeserver. Check the base URL and CORS settings.',
      );
    } finally {
      this.addBusy.set(false);
    }
  }

  async switchTo(profile: HomeserverProfile) {
    this.switchError.set(null);
    this.switchBusyId.set(profile.id);
    try {
      // Re-probe rather than trusting the saved token blindly — it may
      // have been revoked or the account demoted since it was saved.
      await this.api.listUsers({ limit: 1 }, { baseUrl: profile.baseUrl, token: profile.token });
      this.connection.connectToProfile(profile.id);
      this.toast.success(`Switched to ${profile.label}`);
    } catch (err) {
      // Deliberately NOT AuthErrorHandlerService here: a 401/403 on this
      // probe describes the *candidate* profile's token, not the currently
      // active connection. Routing it through authError.handle() would
      // disconnect an unrelated, still-good session just because a
      // different saved credential turned out to be stale.
      this.switchError.set(err instanceof AxeError ? err.message : 'Could not reach that homeserver.');
    } finally {
      this.switchBusyId.set(null);
    }
  }

  removeProfile() {
    const profile = this.confirmRemove();
    if (!profile) return;
    this.removeBusy.set(true);
    this.connection.removeProfile(profile.id);
    this.toast.success('Removed');
    this.confirmRemove.set(null);
    this.removeBusy.set(false);
  }
}
