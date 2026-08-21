import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AxeApiService, type EventReport } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ConnectionService } from '../../core/connection.service';
import { csvFilename, downloadCsv, toCsv } from '../../core/csv';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { CopyButtonComponent } from '../../shared/copy-button';
import { DetailDialogComponent } from '../../shared/detail-dialog';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';
import { PagerComponent } from '../../shared/pager';

type SortKey = 'newest' | 'oldest' | 'score';

@Component({
  selector: 'app-reports',
  imports: [
    DatePipe,
    FormsModule,
    ConfirmDialogComponent,
    CopyButtonComponent,
    DetailDialogComponent,
    IconComponent,
    PageHeaderComponent,
    PagerComponent,
  ],
  templateUrl: './reports.html',
})
export class ReportsComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);
  private connection = inject(ConnectionService);
  private router = inject(Router);

  pageSize = signal(50);
  stack = signal<number[]>([0]);
  search = signal('');
  sort = signal<SortKey>('newest');
  detail = signal<EventReport | null>(null);
  confirmDismiss = signal<EventReport | null>(null);
  dismissBusy = signal(false);

  from = computed(() => this.stack().at(-1) ?? 0);
  page = computed(() => this.stack().length - 1);

  reportsRes = resource({
    params: () => ({
      query: { from: this.from(), limit: this.pageSize() },
      v: this.connection.dataVersion(),
    }),
    loader: ({ params }) => this.api.listReports(params.query),
  });

  // Guarded with hasValue() rather than reading .value() unconditionally:
  // resource().value() throws while the resource is in an error state, and
  // this computed is read from the <app-pager> binding below, which sits
  // outside the isLoading/error/success @if chain in the template — so an
  // API error here must not throw during change detection.
  reports = computed(() => {
    if (!this.reportsRes.hasValue()) return [];
    const term = this.search().trim().toLowerCase();
    const list = this.reportsRes
      .value()
      .event_reports.filter(
        (r) =>
          !term ||
          r.room_id.toLowerCase().includes(term) ||
          r.reporter_id.toLowerCase().includes(term) ||
          r.event_id.toLowerCase().includes(term) ||
          (r.reason ?? '').toLowerCase().includes(term),
      );

    const sorted = [...list];
    switch (this.sort()) {
      case 'oldest':
        return sorted.sort(
          (a, b) => new Date(a.received_ts).getTime() - new Date(b.received_ts).getTime(),
        );
      case 'score':
        // Most negative first — a score is how bad the reporter said it
        // was, and -100 is worse than -1. Unscored reports sort last
        // rather than being treated as 0, which would rank them above
        // genuinely-scored complaints.
        return sorted.sort((a, b) => (a.score ?? 1) - (b.score ?? 1));
      default:
        return sorted.sort(
          (a, b) => new Date(b.received_ts).getTime() - new Date(a.received_ts).getTime(),
        );
    }
  });

  /** Rooms named by more than one report on this page, worst first — the
   * closest thing to a "where is this coming from" summary that a
   * read-only report feed can support. */
  hotRooms = computed(() => {
    const counts = new Map<string, number>();
    for (const r of this.reports()) counts.set(r.room_id, (counts.get(r.room_id) ?? 0) + 1);
    return [...counts.entries()]
      .filter(([, count]) => count > 1)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([roomId, count]) => ({ roomId, count }));
  });

  detailEntries = computed(() => Object.entries(this.detail() ?? {}));

  constructor() {
    effect(() => {
      const err = this.reportsRes.error();
      if (err) this.authError.handle(err);
    });
  }

  resetToFirstPage() {
    this.stack.set([0]);
  }

  prevPage() {
    this.stack.update((s) => s.slice(0, -1));
  }

  nextPage() {
    const next = this.reportsRes.value()?.next_token;
    if (next != null) this.stack.update((s) => [...s, next]);
  }

  setPageSize(n: number) {
    this.pageSize.set(n);
    this.stack.set([0]);
  }

  /** Hand a reporter's id to the notices page, so replying to them doesn't
   * need the id copied across by hand. */
  noticeReporter(report: EventReport) {
    void this.router.navigate(['/notices'], { queryParams: { user: report.reporter_id } });
  }

  /** Jump to Rooms pre-filtered to this room, so the admin can inspect or
   * purge it without copying the id across by hand. */
  inspectRoom(roomId: string) {
    void this.router.navigate(['/rooms'], { queryParams: { q: roomId } });
  }

  /**
   * Permanently deletes the report. There is no "resolved" status on the
   * real admin API — this mirrors Synapse, which only supports deleting a
   * report outright — so unlike the bulk actions on Users this has no
   * softer alternative and is always confirmed first.
   */
  async dismissReport() {
    const report = this.confirmDismiss();
    if (!report) return;
    this.dismissBusy.set(true);
    try {
      await this.api.deleteReport(report.id);
      this.toast.success(`Report #${report.id} dismissed`);
      this.confirmDismiss.set(null);
      // The detail dialog can be open on the same report the confirm
      // dialog was launched from (the "Dismiss report" action inside it);
      // close it too rather than leaving it showing a report that no
      // longer exists.
      if (this.detail()?.id === report.id) this.detail.set(null);
      this.reportsRes.reload();
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.dismissBusy.set(false);
    }
  }

  exportCsv() {
    downloadCsv(
      csvFilename('event-reports'),
      toCsv(this.reports(), [
        { header: 'id', value: (r) => r.id },
        { header: 'received_ts', value: (r) => r.received_ts },
        { header: 'reporter_id', value: (r) => r.reporter_id },
        { header: 'room_id', value: (r) => r.room_id },
        { header: 'event_id', value: (r) => r.event_id },
        { header: 'score', value: (r) => r.score },
        { header: 'reason', value: (r) => r.reason },
      ]),
    );
  }
}
