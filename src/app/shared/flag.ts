import { Component, computed, input } from '@angular/core';

export type FlagTone = 'danger' | 'warn' | 'ok' | 'muted';

const TONE_CLASSES: Record<FlagTone, string> = {
  danger: 'border-destructive/40 bg-destructive/10 text-destructive',
  warn: 'border-primary/40 bg-primary/10 text-primary',
  ok: 'border-border bg-secondary text-secondary-foreground',
  muted: 'border-border bg-transparent text-muted-foreground',
};

@Component({
  selector: 'app-flag',
  template: `<span
    class="inline-flex items-center rounded-sm border px-1.5 py-0 text-[10px] uppercase tracking-wide"
    [class]="cls()"
    >{{ label() }}</span
  >`,
})
export class FlagComponent {
  label = input.required<string>();
  tone = input.required<FlagTone>();

  cls = computed(() => TONE_CLASSES[this.tone()]);
}
