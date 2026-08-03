import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminUser, AxeApiService } from '../../core/axe-api.service';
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

export type BulkAction = 'ban' | 'unban' | 'deactivate';

type TriState = 'any' | 'yes' | 'no';
function triToBool(v: TriState): boolean | undefined {
  return v === 'any' ? undefined : v === 'yes';
}

@Component({
  selector: 'app-users',
  imports: [
    FormsModule,
    IconComponent,
    PageHeaderComponent,
    PagerComponent,
    FlagComponent,
    ConfirmDialogComponent,
    CopyButtonComponent,
    DetailDialogComponent,
  ],
  templateUrl: './users.html',
})
export class UsersComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);
  private connection = inject(ConnectionService);

  pageSize = signal(50);
  stack = signal<number[]>([0]);
  guests = signal<TriState>('any');
  deactivated = signal<TriState>('any');
  search = signal('');
  sortAsc = signal(true);

  detail = signal<string | null>(null);
  confirmDeactivate = signal<AdminUser | null>(null);
  confirmBan = signal<AdminUser | null>(null);
  banBusy = signal(false);
  deactivateBusy = signal(false);

  /** User ids ticked for a bulk action. Scoped to the current page — the
   * API paginates and the checkbox in the header can only speak for the
   * rows actually on screen, so carrying a selection across a page change
   * would let an admin act on accounts they never saw. */
  selected = signal<ReadonlySet<string>>(new Set());
  bulkAction = signal<BulkAction | null>(null);
  bulkBusy = signal(false);
  bulkDone = signal(0);
  bulkFailures = signal<{ name: string; message: string }[]>([]);

  from = computed(() => this.stack().at(-1) ?? 0);
  page = computed(() => this.stack().length - 1);

  usersRes = resource({
    // `query` is exactly what the API method receives; `v` sits alongside
    // it purely to retrigger the resource, rather than being smuggled into
    // the call's arguments where it would look like a real query param.
    params: () => ({
      query: {
        from: this.from(),
        limit: this.pageSize(),
        guests: triToBool(this.guests()),
        deactivated: triToBool(this.deactivated()),
      },
      v: this.connection.dataVersion(),
    }),
    loader: ({ params }) => this.api.listUsers(params.query),
  });

  // Guarded with hasValue(): resource().value() throws while the resource
  // is in an error state, and this computed is now read from the header's
  // export button and the bulk toolbar, both of which sit outside the
  // template's isLoading/error/success chain — so a failed request here
  // must not throw during change detection.
  rows = computed(() => {
    if (!this.usersRes.hasValue()) return [];
    const term = this.search().trim().toLowerCase();
    const list = this.usersRes.value().users.filter((u) => u.name.toLowerCase().includes(term));
    const asc = this.sortAsc();
    return [...list].sort((a, b) => (asc ? 1 : -1) * a.name.localeCompare(b.name));
  });

  detailRes = resource({
    params: () => this.detail() ?? undefined,
    loader: ({ params }) => this.api.getUser(params),
  });

  detailEntries = computed(() => Object.entries(this.detailRes.value() ?? {}));

  /** Only rows currently visible count towards the selection state — a tick
   * left behind by a filter change must not keep the header checkbox lit. */
  selectedRows = computed(() => this.rows().filter((u) => this.selected().has(u.name)));
  selectedCount = computed(() => this.selectedRows().length);
  allSelected = computed(
    () => this.rows().length > 0 && this.selectedCount() === this.rows().length,
  );
  someSelected = computed(() => this.selectedCount() > 0 && !this.allSelected());

  bulkLabel = computed(() => {
    switch (this.bulkAction()) {
      case 'ban':
        return 'Shadow-ban';
      case 'unban':
        return 'Lift shadow ban';
      case 'deactivate':
        return 'Deactivate';
      default:
        return '';
    }
  });

  constructor() {
    effect(() => {
      const err = this.usersRes.error();
      if (err) this.authError.handle(err);
    });

    // Drop the selection whenever the underlying page changes. Reading the
    // params (rather than the rows) means this fires on the page/filter
    // change itself, not on every incidental re-read of the same page.
    effect(() => {
      this.from();
      this.pageSize();
      this.guests();
      this.deactivated();
      this.selected.set(new Set());
    });
  }

  toggleSelect(name: string) {
    this.selected.update((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  toggleSelectAll() {
    this.selected.set(this.allSelected() ? new Set() : new Set(this.rows().map((u) => u.name)));
  }

  clearSelection() {
    this.selected.set(new Set());
  }

  isSelected(name: string) {
    return this.selected().has(name);
  }

  startBulk(action: BulkAction) {
    this.bulkFailures.set([]);
    this.bulkDone.set(0);
    this.bulkAction.set(action);
  }

  /**
   * Apply the staged action to every selected row, one request at a time.
   *
   * Sequential on purpose: these endpoints are rate-limited, and firing
   * fifty deactivations in parallel is the fastest way to get a 429 that
   * leaves the batch half-applied with no record of where it stopped. Each
   * failure is collected and reported rather than aborting the run — an
   * admin who selected forty spam accounts wants the other thirty-nine
   * handled even if one has already been deactivated.
   */
  async runBulk() {
    const action = this.bulkAction();
    if (!action) return;
    const targets = this.selectedRows();

    this.bulkBusy.set(true);
    this.bulkDone.set(0);
    this.bulkFailures.set([]);

    for (const user of targets) {
      try {
        if (action === 'deactivate') await this.api.deactivateUser(user.name);
        else await this.api.setShadowBan(user.name, action === 'ban');
      } catch (e) {
        if (this.authError.handle(e)) {
          // The token is gone; every remaining request would fail the same
          // way, so stop rather than generating one error per row.
          this.bulkBusy.set(false);
          this.bulkAction.set(null);
          return;
        }
        this.bulkFailures.update((list) => [...list, { name: user.name, message: (e as Error).message }]);
      } finally {
        this.bulkDone.update((n) => n + 1);
      }
    }

    const failed = this.bulkFailures().length;
    const succeeded = targets.length - failed;
    if (failed === 0) {
      this.toast.success(`${succeeded} ${succeeded === 1 ? 'account' : 'accounts'} updated`);
      this.bulkAction.set(null);
      this.selected.set(new Set());
    } else {
      // Dialog stays open so the failures list is readable.
      this.toast.error(`${failed} of ${targets.length} failed`);
    }

    this.bulkBusy.set(false);
    this.usersRes.reload();
  }

  exportCsv() {
    downloadCsv(
      csvFilename('users'),
      toCsv(this.rows(), [
        { header: 'name', value: (u) => u.name },
        { header: 'admin', value: (u) => u.admin },
        { header: 'is_guest', value: (u) => u.is_guest },
        { header: 'deactivated', value: (u) => u.deactivated },
        { header: 'shadow_banned', value: (u) => u.shadow_banned },
      ]),
    );
  }

  resetToFirstPage() {
    this.stack.set([0]);
  }

  prevPage() {
    this.stack.update((s) => s.slice(0, -1));
  }

  nextPage() {
    const next = this.usersRes.value()?.next_token;
    if (next != null) this.stack.update((s) => [...s, next]);
  }

  setPageSize(n: number) {
    this.pageSize.set(n);
    this.resetToFirstPage();
  }

  async toggleBan() {
    const user = this.confirmBan();
    if (!user) return;
    this.banBusy.set(true);
    try {
      await this.api.setShadowBan(user.name, !user.shadow_banned);
      this.toast.success(user.shadow_banned ? 'Shadow-ban lifted' : 'User shadow-banned');
      this.confirmBan.set(null);
      this.usersRes.reload();
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.banBusy.set(false);
    }
  }

  async deactivate() {
    const user = this.confirmDeactivate();
    if (!user) return;
    this.deactivateBusy.set(true);
    try {
      await this.api.deactivateUser(user.name);
      this.toast.success('Account deactivated');
      this.confirmDeactivate.set(null);
      this.usersRes.reload();
    } catch (e) {
      if (!this.authError.handle(e)) this.toast.error((e as Error).message);
    } finally {
      this.deactivateBusy.set(false);
    }
  }
}
