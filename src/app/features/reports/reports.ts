import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, resource, signal } from '@angular/core';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';
import { PagerComponent } from '../../shared/pager';

@Component({
  selector: 'app-reports',
  imports: [DatePipe, IconComponent, PageHeaderComponent, PagerComponent],
  templateUrl: './reports.html',
})
export class ReportsComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);

  pageSize = signal(50);
  stack = signal<number[]>([0]);

  from = computed(() => this.stack().at(-1) ?? 0);
  page = computed(() => this.stack().length - 1);

  reportsRes = resource({
    params: () => ({ from: this.from(), limit: this.pageSize() }),
    loader: ({ params }) => this.api.listReports(params),
  });

  // Guarded with hasValue() rather than reading .value() unconditionally:
  // resource().value() throws while the resource is in an error state, and
  // this computed is read from the <app-pager> binding below, which sits
  // outside the isLoading/error/success @if chain in the template — so an
  // API error here must not throw during change detection.
  reports = computed(() => {
    if (!this.reportsRes.hasValue()) return [];
    return [...this.reportsRes.value().event_reports].sort(
      (a, b) => new Date(b.received_ts).getTime() - new Date(a.received_ts).getTime(),
    );
  });

  constructor() {
    effect(() => {
      const err = this.reportsRes.error();
      if (err) this.authError.handle(err);
    });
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
}
