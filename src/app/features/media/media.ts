import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

@Component({
  selector: 'app-media',
  imports: [FormsModule, IconComponent, PageHeaderComponent, ConfirmDialogComponent],
  templateUrl: './media.html',
})
export class MediaComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);

  serverName = signal('');
  mediaId = signal('');
  pending = signal<boolean | null>(null);
  busy = signal(false);

  async submit() {
    const quarantined = this.pending();
    if (quarantined === null) return;
    this.busy.set(true);
    try {
      await this.api.setMediaQuarantine(this.serverName().trim(), this.mediaId().trim(), quarantined);
      this.toast.success(quarantined ? 'Media quarantined' : 'Media released from quarantine');
      this.pending.set(null);
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
