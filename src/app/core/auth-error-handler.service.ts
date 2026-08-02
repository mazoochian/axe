import { Injectable, inject } from '@angular/core';
import { AxeError } from './axe-api.service';
import { ConnectionService } from './connection.service';
import { ToastService } from './toast.service';

@Injectable({ providedIn: 'root' })
export class AuthErrorHandlerService {
  private connection = inject(ConnectionService);
  private toast = inject(ToastService);

  /** Returns true if the error was an auth failure (and was handled by dropping the connection). */
  handle(error: unknown): boolean {
    if (error instanceof AxeError && (error.isForbidden || error.isUnauthorized)) {
      this.toast.error(
        error.isForbidden
          ? 'This account is not a server admin.'
          : 'Access token is invalid or expired.',
      );
      this.connection.disconnect();
      return true;
    }
    return false;
  }
}
