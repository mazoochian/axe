import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-pager',
  imports: [FormsModule],
  template: `
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2 text-xs text-muted-foreground"
    >
      <div>{{ rangeLabel() }} of {{ total() }}</div>
      <div class="flex items-center gap-2">
        <label class="flex items-center gap-2">
          Rows
          <select
            [ngModel]="pageSize()"
            (ngModelChange)="pageSizeChange.emit(+$event)"
            class="h-7 rounded-sm border border-input bg-background px-1.5 text-xs"
          >
            @for (n of sizes; track n) {
              <option [value]="n">{{ n }}</option>
            }
          </select>
        </label>
        <button
          type="button"
          class="h-7 rounded-sm border border-input px-2 text-xs disabled:opacity-40"
          [disabled]="page() === 0"
          (click)="prev.emit()"
        >
          Prev
        </button>
        <button
          type="button"
          class="h-7 rounded-sm border border-input px-2 text-xs disabled:opacity-40"
          [disabled]="!hasNext()"
          (click)="next.emit()"
        >
          Next
        </button>
      </div>
    </div>
  `,
})
export class PagerComponent {
  page = input.required<number>();
  pageSize = input.required<number>();
  total = input.required<number>();
  count = input.required<number>();
  hasNext = input.required<boolean>();

  prev = output<void>();
  next = output<void>();
  pageSizeChange = output<number>();

  readonly sizes = [25, 50, 100, 250];

  rangeLabel = computed(() => {
    const p = this.page();
    const ps = this.pageSize();
    const c = this.count();
    return c > 0 ? `${p * ps + 1}–${p * ps + c}` : '0';
  });
}
