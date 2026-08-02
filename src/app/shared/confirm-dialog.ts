import { Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IconComponent } from './icon';

let nextId = 0;

@Component({
  selector: 'app-confirm-dialog',
  imports: [FormsModule, IconComponent],
  template: `
    @if (open()) {
      <div
        #overlay
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="titleId"
        (click)="cancel()"
        (keydown.escape)="cancel()"
      >
        <div
          class="animate-in w-full max-w-md rounded-md border border-border bg-popover p-5 text-popover-foreground shadow-lg"
          (click)="$event.stopPropagation()"
        >
          <h2 [id]="titleId" class="text-sm font-semibold" [class.text-destructive]="destructive()">
            {{ title() }}
          </h2>
          <div class="mt-2 space-y-2 text-xs text-muted-foreground">
            <ng-content></ng-content>
          </div>

          @if (typeToConfirm(); as expected) {
            <div class="mt-4 space-y-1.5">
              <label class="block text-xs text-muted-foreground">
                Type <span class="mono-id text-foreground">{{ expected }}</span> to confirm
                <input
                  [ngModel]="typed()"
                  (ngModelChange)="typed.set($event)"
                  spellcheck="false"
                  class="mt-1.5 block h-8 w-full rounded-sm border border-input bg-background px-2 font-mono text-xs text-foreground outline-none focus:ring-1 focus:ring-ring"
                />
              </label>
            </div>
          }

          <div class="mt-5 flex justify-end gap-2">
            <button
              type="button"
              class="h-8 rounded-sm border border-input px-3 text-xs hover:bg-accent disabled:opacity-50"
              [disabled]="busy()"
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
  readonly titleId = `confirm-dialog-title-${++nextId}`;

  private overlay = viewChild<ElementRef<HTMLElement>>('overlay');

  locked = computed(() => {
    const expected = this.typeToConfirm();
    return expected ? this.typed().trim() !== expected : false;
  });

  constructor() {
    effect(() => {
      if (!this.open()) {
        this.typed.set('');
        return;
      }
      // Move focus into the dialog so Escape/Tab work immediately and
      // screen readers announce it, without adding a full focus-trap.
      this.overlay()?.nativeElement.focus();
    });
  }

  cancel() {
    // Matches the Confirm button's disabled-while-busy treatment: once a
    // request is in flight, closing the dialog (Cancel, Escape, or a
    // backdrop click) would hide it while the action keeps running
    // unattended in the background, which reads as "I cancelled that" even
    // though it didn't actually stop anything.
    if (this.busy()) return;
    this.openChange.emit(false);
  }
}
