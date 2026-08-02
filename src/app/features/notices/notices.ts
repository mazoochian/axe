import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

@Component({
  selector: 'app-notices',
  imports: [FormsModule, IconComponent, PageHeaderComponent, ConfirmDialogComponent],
  templateUrl: './notices.html',
})
export class NoticesComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);

  userId = signal('');
  message = signal('');
  confirm = signal(false);
  busy = signal(false);

  valid = computed(() => /^@[^:]+:.+/.test(this.userId().trim()) && this.message().trim().length > 0);

  async send() {
    this.busy.set(true);
    try {
      const result = await this.api.sendServerNotice(this.userId().trim(), this.message().trim());
      this.toast.success(`Notice sent (${result.event_id})`);
      this.confirm.set(false);
      this.message.set('');
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
