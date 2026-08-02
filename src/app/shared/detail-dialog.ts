import { Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';

let nextId = 0;

/**
 * Shared modal shell for the "detail" popups used by Users and Rooms (view
 * a single record's raw fields). Extracted so the two nearly-identical
 * hand-rolled overlays don't drift, and so keyboard/a11y behavior — Escape
 * to close, role="dialog", initial focus — only needs to be right once.
 * Content (loading/error/fields) is left entirely to the caller via
 * ng-content, same division of responsibility as ConfirmDialogComponent.
 */
@Component({
  selector: 'app-detail-dialog',
  template: `
    <div
      #overlay
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      tabindex="-1"
      role="dialog"
      aria-modal="true"
      [attr.aria-labelledby]="titleId"
      (click)="close.emit()"
      (keydown.escape)="close.emit()"
    >
      <div
        class="animate-in w-full max-w-md rounded-md border border-border bg-popover p-5 text-popover-foreground shadow-lg"
        (click)="$event.stopPropagation()"
      >
        <h2 [id]="titleId" class="mono-id break-all text-sm font-semibold">{{ title() }}</h2>
        <div class="mt-3">
          <ng-content></ng-content>
        </div>
        <div class="mt-4 flex justify-end">
          <button
            type="button"
            class="h-8 rounded-sm border border-input px-3 text-xs hover:bg-accent"
            (click)="close.emit()"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  `,
})
export class DetailDialogComponent {
  title = input.required<string>();
  close = output<void>();

  readonly titleId = `detail-dialog-title-${++nextId}`;

  private overlay = viewChild<ElementRef<HTMLElement>>('overlay');

  constructor() {
    // The component only ever exists in the DOM while shown (callers wrap
    // it in an `@if`), so — unlike ConfirmDialogComponent, which stays
    // mounted and toggles internally — focusing once after first render is
    // enough to move focus into the dialog for Escape/AT users.
    afterNextRender(() => this.overlay()?.nativeElement.focus());
  }
}
