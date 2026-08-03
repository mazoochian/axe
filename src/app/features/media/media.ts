import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ConnectionService } from '../../core/connection.service';
import { DemoService } from '../../core/demo/demo.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { CopyButtonComponent } from '../../shared/copy-button';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

/**
 * Split an `mxc://<server>/<media id>` URI. Everything an admin copies —
 * from a client's "copy link", from a log line, from a report — is in this
 * form, never as two separate fields, so accepting it directly removes the
 * one step where a mis-split id silently quarantines nothing.
 */
export function parseMxc(raw: string): { serverName: string; mediaId: string } | null {
  const match = /^mxc:\/\/([^/\s]+)\/([^/\s?#]+)/i.exec(raw.trim());
  return match ? { serverName: match[1], mediaId: match[2] } : null;
}

interface ActionLogEntry {
  mxc: string;
  quarantined: boolean;
  at: Date;
}

@Component({
  selector: 'app-media',
  imports: [
    FormsModule,
    IconComponent,
    PageHeaderComponent,
    ConfirmDialogComponent,
    CopyButtonComponent,
  ],
  templateUrl: './media.html',
})
export class MediaComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);
  private connection = inject(ConnectionService);
  demo = inject(DemoService);

  serverName = signal('');
  mediaId = signal('');
  pending = signal<boolean | null>(null);
  busy = signal(false);

  /** Local record of what this session changed. There is no endpoint to
   * read a media item's quarantine state back, so without this an admin
   * has no way to tell what they have already actioned. */
  log = signal<ActionLogEntry[]>([]);

  mxcUri = computed(() => `mxc://${this.serverName().trim()}/${this.mediaId().trim()}`);
  ready = computed(() => !!this.serverName().trim() && !!this.mediaId().trim());

  /** In demo mode the seeded catalogue is shown so the page can actually
   * be exercised: the real admin API has no endpoint to browse or search
   * media, so there is otherwise nothing to discover a valid id with.
   *
   * `dataVersion` is read purely to establish a dependency — the snapshot
   * is a plain mutable object, not a signal, so quarantining an item would
   * otherwise leave this list showing the old state forever. The spread
   * matters for the same reason: without a fresh array reference the
   * template's `@for` has nothing to notice. */
  catalogue = computed(() => {
    this.connection.dataVersion();
    return this.demo.active() ? [...this.demo.snapshot().media] : [];
  });

  /**
   * Accept a pasted mxc:// URI in either field and split it across both.
   * Falls back to treating the input as a literal value when it isn't a
   * URI, so typing an id by hand still works.
   */
  onServerInput(value: string) {
    const parsed = parseMxc(value);
    if (parsed) {
      this.serverName.set(parsed.serverName);
      this.mediaId.set(parsed.mediaId);
      return;
    }
    this.serverName.set(value);
  }

  onMediaInput(value: string) {
    const parsed = parseMxc(value);
    if (parsed) {
      this.serverName.set(parsed.serverName);
      this.mediaId.set(parsed.mediaId);
      return;
    }
    this.mediaId.set(value);
  }

  /** Load a catalogue row into the form and stage the opposite action. */
  pick(serverName: string, mediaId: string, quarantined: boolean) {
    this.serverName.set(serverName);
    this.mediaId.set(mediaId);
    this.pending.set(!quarantined);
  }

  async submit() {
    const quarantined = this.pending();
    if (quarantined === null) return;
    this.busy.set(true);
    const uri = this.mxcUri();
    try {
      await this.api.setMediaQuarantine(
        this.serverName().trim(),
        this.mediaId().trim(),
        quarantined,
      );
      this.toast.success(quarantined ? 'Media quarantined' : 'Media released from quarantine');
      this.log.update((entries) => [{ mxc: uri, quarantined, at: new Date() }, ...entries]);
      this.pending.set(null);
      // The demo catalogue renders live quarantine state, so it has to
      // re-read after a successful change.
      if (this.demo.active()) this.connection.bumpDataVersion();
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
