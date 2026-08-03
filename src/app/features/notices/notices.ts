import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ConnectionService } from '../../core/connection.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

/** Starting points for the messages an admin actually sends. Picking one
 * fills the box and stays fully editable — these are not canned sends. */
const TEMPLATES: { label: string; body: string }[] = [
  {
    label: 'Scheduled maintenance',
    body: 'This homeserver will be unavailable for scheduled maintenance on <date> from <start> to <end> UTC. Messages sent during this window may be delayed.',
  },
  {
    label: 'Policy warning',
    body: 'Your recent activity was reported for breaching the server rules. Please review them at <link>. Continued breaches may result in your account being suspended.',
  },
  {
    label: 'Account action',
    body: 'Your account has been restricted following a moderation review. If you believe this is a mistake, reply to this message and an administrator will look at it again.',
  },
  {
    label: 'Security notice',
    body: 'We detected an unusual sign-in on your account. If this was not you, change your password and review your active sessions immediately.',
  },
];

@Component({
  selector: 'app-notices',
  imports: [FormsModule, IconComponent, PageHeaderComponent, ConfirmDialogComponent],
  templateUrl: './notices.html',
})
export class NoticesComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);
  private connection = inject(ConnectionService);
  private route = inject(ActivatedRoute);

  readonly templates = TEMPLATES;
  readonly maxLength = 4000;

  userId = signal('');
  message = signal('');
  confirm = signal(false);
  busy = signal(false);

  /** Notices sent from this tab. The admin API has no "sent notices"
   * endpoint, so this is session-local by necessity — the template says so
   * rather than implying it is a server-side audit trail. */
  sent = signal<{ userId: string; body: string; eventId: string; at: Date }[]>([]);

  /** Backs the recipient datalist. `limit: 1000` is the API's own ceiling;
   * on a homeserver bigger than that the field still accepts any id typed
   * by hand — the list is only a convenience. */
  usersRes = resource({
    params: () => ({ v: this.connection.dataVersion() }),
    loader: () => this.api.listUsers({ limit: 1000 }),
  });

  /** Deactivated accounts are left out of the suggestions: sending to one
   * succeeds, but nobody will ever read it. */
  suggestions = computed(() =>
    (this.usersRes.hasValue() ? this.usersRes.value().users : [])
      .filter((u) => !u.deactivated)
      .map((u) => u.name),
  );

  valid = computed(
    () =>
      /^@[^:]+:.+/.test(this.userId().trim()) &&
      this.message().trim().length > 0 &&
      this.message().length <= this.maxLength,
  );

  remaining = computed(() => this.maxLength - this.message().length);

  constructor() {
    effect(() => {
      const err = this.usersRes.error();
      if (err) this.authError.handle(err);
    });

    // `?user=` lets the report feed hand a reporter's id straight to this
    // form. Subscribed rather than read from the snapshot so a second jump
    // while already on this page still lands.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const user = params.get('user');
      if (user) this.userId.set(user);
    });
  }

  applyTemplate(body: string) {
    this.message.set(body);
  }

  async send() {
    this.busy.set(true);
    const recipient = this.userId().trim();
    const body = this.message().trim();
    try {
      const result = await this.api.sendServerNotice(recipient, body);
      this.toast.success(`Notice sent (${result.event_id})`);
      this.sent.update((list) => [
        { userId: recipient, body, eventId: result.event_id, at: new Date() },
        ...list,
      ]);
      this.confirm.set(false);
      this.message.set('');
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
