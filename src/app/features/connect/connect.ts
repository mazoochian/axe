import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AxeError, AxeApiService, normalizeBaseUrl } from '../../core/axe-api.service';
import { ConnectionService, type AxeConnection } from '../../core/connection.service';
import { IconComponent } from '../../shared/icon';

@Component({
  selector: 'app-connect',
  imports: [FormsModule, IconComponent],
  templateUrl: './connect.html',
})
export class ConnectComponent {
  private connection = inject(ConnectionService);
  private api = inject(AxeApiService);

  baseUrl = signal('https://matrix.example.com');
  token = signal('');
  error = signal<string | null>(null);
  busy = signal(false);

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
}
