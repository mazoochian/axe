import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AxeError, AxeApiService, normalizeBaseUrl } from '../../core/axe-api.service';
import { ConnectionService, type AxeConnection, type HomeserverProfile } from '../../core/connection.service';
import { DEMO_BASE_URL, DEMO_TOKEN } from '../../core/demo/demo.service';
import { IconComponent } from '../../shared/icon';

@Component({
  selector: 'app-connect',
  imports: [FormsModule, IconComponent],
  templateUrl: './connect.html',
})
export class ConnectComponent {
  connection = inject(ConnectionService);
  private api = inject(AxeApiService);

  profiles = this.connection.profiles;

  baseUrl = signal('https://matrix.example.com');
  token = signal('');
  remember = signal(false);
  rememberLabel = signal('');
  error = signal<string | null>(null);
  busy = signal(false);

  savedBusyId = signal<string | null>(null);

  async onSubmit(e: Event) {
    e.preventDefault();
    this.error.set(null);
    this.busy.set(true);
    const candidate: AxeConnection = {
      baseUrl: normalizeBaseUrl(this.baseUrl()),
      token: this.token().trim(),
    };
    try {
      await this.api.listUsers({ limit: 1 }, candidate);
      if (this.remember()) {
        this.connection.saveProfile(this.rememberLabel(), candidate);
      }
      this.connection.connect(candidate);
    } catch (err) {
      if (err instanceof AxeError) {
        this.error.set(err.message);
      } else {
        this.error.set('Could not reach the homeserver. Check the base URL and CORS settings.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** Quick-connect to a saved profile — still re-probes rather than
   * trusting the stored token blindly, since it may have been revoked or
   * the account demoted since it was saved. */
  async connectSaved(profile: HomeserverProfile) {
    this.error.set(null);
    this.savedBusyId.set(profile.id);
    const candidate: AxeConnection = { baseUrl: profile.baseUrl, token: profile.token };
    try {
      await this.api.listUsers({ limit: 1 }, candidate);
      this.connection.connect(candidate);
    } catch (err) {
      if (err instanceof AxeError) {
        this.error.set(err.message);
      } else {
        this.error.set('Could not reach the homeserver. Check the base URL and CORS settings.');
      }
    } finally {
      this.savedBusyId.set(null);
    }
  }

  removeSaved(id: string) {
    this.connection.removeProfile(id);
  }

  /**
   * Enter demo mode. Unlike the real paths above this doesn't probe first
   * — there is nothing to probe, the server is in-process — and it
   * deliberately doesn't offer to save a profile: a demo connection is
   * disposable by design, and an entry in the saved-homeserver list that
   * points at nothing real would just be clutter.
   */
  enterDemo() {
    this.error.set(null);
    this.connection.connect({ baseUrl: DEMO_BASE_URL, token: DEMO_TOKEN });
  }
}
