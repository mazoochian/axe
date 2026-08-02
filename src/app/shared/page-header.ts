import { Component, input } from '@angular/core';

@Component({
  selector: 'app-page-header',
  template: `
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
      <div>
        <h1 class="text-lg font-semibold tracking-tight">{{ title() }}</h1>
        @if (description()) {
          <p class="mt-1 max-w-2xl text-xs text-muted-foreground">{{ description() }}</p>
        }
      </div>
      <ng-content></ng-content>
    </div>
  `,
})
export class PageHeaderComponent {
  title = input.required<string>();
  description = input<string>();
}
