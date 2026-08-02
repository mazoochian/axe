import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminUser, AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ToastService } from '../../core/toast.service';
import { ConfirmDialogComponent } from '../../shared/confirm-dialog';
import { DetailDialogComponent } from '../../shared/detail-dialog';
import { FlagComponent } from '../../shared/flag';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';
import { PagerComponent } from '../../shared/pager';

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
    DetailDialogComponent,
  ],
  templateUrl: './users.html',
})
export class UsersComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private toast = inject(ToastService);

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

  from = computed(() => this.stack().at(-1) ?? 0);
  page = computed(() => this.stack().length - 1);

  usersRes = resource({
    params: () => ({
      from: this.from(),
      limit: this.pageSize(),
      guests: triToBool(this.guests()),
      deactivated: triToBool(this.deactivated()),
    }),
    loader: ({ params }) => this.api.listUsers(params),
  });

  rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    const list = (this.usersRes.value()?.users ?? []).filter((u) => u.name.toLowerCase().includes(term));
    const asc = this.sortAsc();
    return [...list].sort((a, b) => (asc ? 1 : -1) * a.name.localeCompare(b.name));
  });

  detailRes = resource({
    params: () => this.detail() ?? undefined,
    loader: ({ params }) => this.api.getUser(params),
  });

  detailEntries = computed(() => Object.entries(this.detailRes.value() ?? {}));

  constructor() {
    effect(() => {
      const err = this.usersRes.error();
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
