import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AdminRoom, AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ConnectionService } from '../../core/connection.service';
import { csvFilename, downloadCsv, toCsv } from '../../core/csv';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { CopyButtonComponent } from '../../shared/copy-button';
import { DetailDialogComponent } from '../../shared/detail-dialog';
import { FlagComponent } from '../../shared/flag';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';
import { PagerComponent } from '../../shared/pager';

@Component({
  selector: 'app-rooms',
  imports: [
    FormsModule,
    IconComponent,
    PageHeaderComponent,
    PagerComponent,
    FlagComponent,
    ConfirmDialogComponent,
    DetailDialogComponent,
    CopyButtonComponent,
  ],
  templateUrl: './rooms.html',
})
export class RoomsComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);
  private connection = inject(ConnectionService);
  private route = inject(ActivatedRoute);

  pageSize = signal(50);
  stack = signal<number[]>([0]);
  search = signal('');
  sortAsc = signal(true);

  detail = signal<string | null>(null);
  confirmPurge = signal<AdminRoom | null>(null);
  purgeBusy = signal(false);

  from = computed(() => this.stack().at(-1) ?? 0);
  page = computed(() => this.stack().length - 1);

  roomsRes = resource({
    params: () => ({
      query: { from: this.from(), limit: this.pageSize() },
      v: this.connection.dataVersion(),
    }),
    loader: ({ params }) => this.api.listRooms(params.query),
  });

  // Guarded with hasValue() for the same reason as Users: the header's
  // export button reads this outside the template's isLoading/error/success
  // chain, and resource().value() throws while the resource has errored.
  rows = computed(() => {
    if (!this.roomsRes.hasValue()) return [];
    const term = this.search().trim().toLowerCase();
    const list = this.roomsRes.value().rooms.filter(
      (r) =>
        r.room_id.toLowerCase().includes(term) ||
        (r.name ?? '').toLowerCase().includes(term) ||
        r.creator.toLowerCase().includes(term),
    );
    const asc = this.sortAsc();
    return [...list].sort(
      (a, b) => (asc ? 1 : -1) * (a.name ?? a.room_id).localeCompare(b.name ?? b.room_id),
    );
  });

  detailRes = resource({
    params: () => this.detail() ?? undefined,
    loader: ({ params }) => this.api.getRoom(params),
  });

  detailEntries = computed(() => Object.entries(this.detailRes.value() ?? {}));

  constructor() {
    effect(() => {
      const err = this.roomsRes.error();
      if (err) this.authError.handle(err);
    });

    // `?q=` lets other pages (the report feed's "Inspect room") hand a
    // room id straight to this table's filter. Subscribed rather than read
    // from the snapshot because the router reuses this component when only
    // the query string changes — a snapshot read would silently ignore
    // every jump after the first.
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const q = params.get('q');
      if (q !== null) {
        this.search.set(q);
        this.stack.set([0]);
      }
    });
  }

  exportCsv() {
    downloadCsv(
      csvFilename('rooms'),
      toCsv(this.rows(), [
        { header: 'room_id', value: (r) => r.room_id },
        { header: 'canonical_alias', value: (r) => r.name },
        { header: 'creator', value: (r) => r.creator },
        { header: 'version', value: (r) => r.version },
        { header: 'is_public', value: (r) => r.is_public },
        { header: 'blocked', value: (r) => r.blocked },
      ]),
    );
  }

  prevPage() {
    this.stack.update((s) => s.slice(0, -1));
  }

  nextPage() {
    const next = this.roomsRes.value()?.next_batch;
    if (next != null) this.stack.update((s) => [...s, next]);
  }

  setPageSize(n: number) {
    this.pageSize.set(n);
    this.stack.set([0]);
  }

  async purge() {
    const room = this.confirmPurge();
    if (!room) return;
    this.purgeBusy.set(true);
    try {
      const result = await this.api.deleteRoom(room.room_id);
      this.toast.success(`Room purged (${result.status})`);
      this.confirmPurge.set(null);
      this.roomsRes.reload();
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.purgeBusy.set(false);
    }
  }
}
