import { Component, inject, input, signal } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon';

/**
 * Copies an identifier to the clipboard. Admin work is mostly moving ids
 * between this panel and a terminal, so every id worth showing is worth
 * being able to take with one click.
 */
@Component({
  selector: 'app-copy-button',
  imports: [IconComponent],
  template: `
    <button
      type="button"
      class="inline-flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
      [attr.aria-label]="copied() ? 'Copied' : label()"
      [title]="copied() ? 'Copied' : label()"
      (click)="copy($event)"
    >
      <app-icon [name]="copied() ? 'check' : 'copy'" [size]="12" />
    </button>
  `,
})
export class CopyButtonComponent {
  value = input.required<string>();
  label = input('Copy to clipboard');

  private toast = inject(ToastService);
  copied = signal(false);

  async copy(event: Event) {
    // These buttons sit inside clickable rows; copying an id should not
    // also open the row's detail dialog.
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(this.value());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1200);
    } catch {
      // Clipboard access needs a secure context and can be denied outright
      // — say so rather than showing a success tick that didn't happen.
      this.toast.error('Clipboard is unavailable in this browser context');
    }
  }
}
