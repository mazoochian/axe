import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminRoom, AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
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
  ],
  templateUrl: './rooms.html',
})
export class RoomsComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);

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
    params: () => ({ from: this.from(), limit: this.pageSize() }),
    loader: ({ params }) => this.api.listRooms(params),
  });

  rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    const list = (this.roomsRes.value()?.rooms ?? []).filter(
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
