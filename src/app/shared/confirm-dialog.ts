import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IconComponent } from './icon';

@Component({
  selector: 'app-confirm-dialog',
  imports: [FormsModule, IconComponent],
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        (click)="cancel()"
      >
        <div
          class="animate-in w-full max-w-md rounded-md border border-border bg-popover p-5 text-popover-foreground shadow-lg"
          (click)="$event.stopPropagation()"
        >
          <h2 class="text-sm font-semibold" [class.text-destructive]="destructive()">
            {{ title() }}
          </h2>
          <div class="mt-2 space-y-2 text-xs text-muted-foreground">
            <ng-content></ng-content>
          </div>

          @if (typeToConfirm(); as expected) {
            <div class="mt-4 space-y-1.5">
              <label class="block text-xs text-muted-foreground">
                Type <span class="mono-id text-foreground">{{ expected }}</span> to confirm
              </label>
              <input
                [ngModel]="typed()"
                (ngModelChange)="typed.set($event)"
                spellcheck="false"
                class="h-8 w-full rounded-sm border border-input bg-background px-2 font-mono text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          }

          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="h-8 rounded-sm border border-input px-3 text-xs hover:bg-accent"
              (click)="cancel()"
            >
              Cancel
            </button>
            <button
              type="button"
              class="inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-xs font-medium disabled:opacity-50"
              [class]="
                destructive()
                  ? 'bg-destructive text-white hover:bg-destructive/90'
                  : 'bg-primary text-primary-foreground hover:bg-primary/90'
              "
              [disabled]="locked() || busy()"
              (click)="confirmed.emit()"
            >
              @if (busy()) {
                <app-icon name="loader-2" [size]="14" className="animate-spin" />
              }
              {{ confirmLabel() }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  open = input.required<boolean>();
  title = input.required<string>();
  confirmLabel = input.required<string>();
  destructive = input(false);
  typeToConfirm = input<string>();
  busy = input(false);

  openChange = output<boolean>();
  confirmed = output<void>();

  typed = signal('');

  locked = computed(() => {
    const expected = this.typeToConfirm();
    return expected ? this.typed().trim() !== expected : false;
  });

  constructor() {
    effect(() => {
      if (!this.open()) this.typed.set('');
    });
  }

  cancel() {
    this.openChange.emit(false);
  }
}
