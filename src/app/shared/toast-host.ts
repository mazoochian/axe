import { Component, inject } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon';

@Component({
  selector: 'app-toast-host',
  imports: [IconComponent],
  template: `
    <div class="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2">
      @for (t of toastService.toasts(); track t.id) {
        <div
          class="animate-in pointer-events-auto flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs shadow-lg"
          [class]="
            t.tone === 'error'
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : 'border-border bg-card text-foreground'
          "
        >
          <app-icon [name]="t.tone === 'error' ? 'x' : 'check'" [size]="14" className="mt-0.5" />
          <p class="flex-1">{{ t.message }}</p>
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground"
            aria-label="Dismiss"
            (click)="toastService.dismiss(t.id)"
          >
            <app-icon name="x" [size]="12" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastHostComponent {
  toastService = inject(ToastService);
}
