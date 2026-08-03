import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ConnectionService } from '../core/connection.service';
import { DemoService } from '../core/demo/demo.service';
import { ThemeService } from '../core/theme.service';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon';

export interface Command {
  id: string;
  label: string;
  hint: string;
  icon: string;
  group: 'Navigate' | 'Appearance' | 'Session';
  run: () => void;
}

/**
 * Case-insensitive subsequence match — "srvnot" finds "Server notices".
 * Returns a score (lower is better) or null for no match. Matching on a
 * subsequence rather than a substring is what makes the palette usable
 * without knowing the exact wording of a label.
 */
export function fuzzyScore(haystack: string, needle: string): number | null {
  if (!needle) return 0;
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();

  let hi = 0;
  let score = 0;
  let lastMatch = -1;

  for (const char of n) {
    const found = h.indexOf(char, hi);
    if (found === -1) return null;
    // Penalise gaps, so contiguous runs and word-start hits rank first.
    if (lastMatch !== -1) score += found - lastMatch - 1;
    if (found > 0 && h[found - 1] !== ' ' && found !== lastMatch + 1) score += 1;
    lastMatch = found;
    hi = found + 1;
  }
  return score;
}

@Component({
  selector: 'app-command-palette',
  imports: [FormsModule, IconComponent],
  host: { '(document:keydown)': 'onDocumentKeydown($event)' },
  template: `
    @if (open()) {
      <div
        class="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[12vh]"
        (click)="close()"
      >
        <div
          class="animate-in w-full max-w-lg overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          (click)="$event.stopPropagation()"
        >
          <div class="flex items-center gap-2 border-b border-border px-3">
            <app-icon name="search" [size]="14" className="text-muted-foreground" />
            <input
              #queryInput
              [ngModel]="query()"
              (ngModelChange)="onQueryChange($event)"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="command-palette-list"
              [attr.aria-activedescendant]="activeId()"
              aria-label="Search commands"
              placeholder="Search commands…"
              spellcheck="false"
              autocomplete="off"
              class="h-11 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
            />
            <kbd class="rounded-sm border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
              esc
            </kbd>
          </div>

          <ul id="command-palette-list" role="listbox" class="max-h-80 overflow-y-auto p-1.5">
            @for (group of grouped(); track group.name) {
              <li role="presentation">
                <p class="px-2 pb-1 pt-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                  {{ group.name }}
                </p>
                <ul role="presentation">
                  @for (item of group.items; track item.command.id) {
                    <li
                      [id]="'command-' + item.command.id"
                      role="option"
                      [attr.aria-selected]="item.index === active()"
                      class="flex cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-[13px]"
                      [class]="item.index === active() ? 'bg-accent text-accent-foreground' : ''"
                      (click)="run(item.command)"
                      (mouseenter)="active.set(item.index)"
                    >
                      <app-icon [name]="item.command.icon" [size]="14" className="text-muted-foreground" />
                      <span class="flex-1 truncate">{{ item.command.label }}</span>
                      <span class="truncate text-[11px] text-muted-foreground">
                        {{ item.command.hint }}
                      </span>
                    </li>
                  }
                </ul>
              </li>
            } @empty {
              <li class="px-2 py-6 text-center text-xs text-muted-foreground" role="presentation">
                No commands match “{{ query() }}”.
              </li>
            }
          </ul>

          <div
            class="flex items-center gap-3 border-t border-border px-3 py-2 text-[10px] text-muted-foreground"
          >
            <span class="flex items-center gap-1">
              <app-icon name="arrow-up-down" [size]="11" /> navigate
            </span>
            <span class="flex items-center gap-1">
              <app-icon name="corner-down-left" [size]="11" /> run
            </span>
          </div>
        </div>
      </div>
    }
  `,
})
export class CommandPaletteComponent {
  private router = inject(Router);
  private theme = inject(ThemeService);
  private connection = inject(ConnectionService);
  private demo = inject(DemoService);
  private toast = inject(ToastService);

  open = signal(false);
  query = signal('');
  active = signal(0);

  private queryInput = viewChild<ElementRef<HTMLInputElement>>('queryInput');

  private commands = computed<Command[]>(() => {
    const list: Command[] = [
      { id: 'nav-dashboard', label: 'Dashboard', hint: 'Overview', icon: 'layout-dashboard', group: 'Navigate', run: () => this.go('/') },
      { id: 'nav-users', label: 'Users', hint: 'Accounts', icon: 'users', group: 'Navigate', run: () => this.go('/users') },
      { id: 'nav-rooms', label: 'Rooms', hint: 'Rooms and purges', icon: 'door-closed', group: 'Navigate', run: () => this.go('/rooms') },
      { id: 'nav-reports', label: 'Reports', hint: 'Moderation queue', icon: 'flag', group: 'Navigate', run: () => this.go('/reports') },
      { id: 'nav-media', label: 'Media quarantine', hint: 'Quarantine by id', icon: 'shield-alert', group: 'Navigate', run: () => this.go('/media') },
      { id: 'nav-notices', label: 'Server notices', hint: 'Message a user', icon: 'megaphone', group: 'Navigate', run: () => this.go('/notices') },
      { id: 'nav-settings', label: 'Settings', hint: 'Appearance, profiles', icon: 'settings', group: 'Navigate', run: () => this.go('/settings') },

      { id: 'theme-light', label: 'Appearance: Light', hint: 'Force light', icon: 'sun', group: 'Appearance', run: () => this.theme.setPreference('light') },
      { id: 'theme-dark', label: 'Appearance: Dark', hint: 'Force dark', icon: 'moon', group: 'Appearance', run: () => this.theme.setPreference('dark') },
      { id: 'theme-system', label: 'Appearance: System', hint: 'Follow the OS', icon: 'monitor', group: 'Appearance', run: () => this.theme.setPreference('system') },

      { id: 'session-disconnect', label: 'Disconnect', hint: 'Forget this session', icon: 'unplug', group: 'Session', run: () => this.connection.disconnect() },
    ];

    if (this.demo.active()) {
      list.push({
        id: 'session-reset-demo',
        label: 'Reset demo data',
        hint: 'Undo every change',
        icon: 'rotate-ccw',
        group: 'Session',
        run: () => {
          this.demo.reset();
          this.connection.bumpDataVersion();
          this.toast.success('Demo data reset');
        },
      });
    }
    return list;
  });

  /** Flat, score-ordered match list — the source of truth for what Enter
   * runs and what the arrow keys step through. */
  private matches = computed(() => {
    const q = this.query().trim();
    return this.commands()
      .map((command) => ({ command, score: fuzzyScore(`${command.label} ${command.hint}`, q) }))
      .filter((m): m is { command: Command; score: number } => m.score !== null)
      .sort((a, b) => a.score - b.score);
  });

  /** The same matches, bucketed for display. Each entry keeps its index
   * into the flat list so highlighting stays in step with the keyboard. */
  grouped = computed(() => {
    const groups: { name: string; items: { command: Command; index: number }[] }[] = [];
    this.matches().forEach(({ command }, index) => {
      const bucket = groups.find((g) => g.name === command.group);
      if (bucket) bucket.items.push({ command, index });
      else groups.push({ name: command.group, items: [{ command, index }] });
    });
    return groups;
  });

  activeId = computed(() => {
    const match = this.matches()[this.active()];
    return match ? `command-${match.command.id}` : null;
  });

  constructor() {
    effect(() => {
      if (this.open()) this.queryInput()?.nativeElement.focus();
    });
  }

  onDocumentKeydown(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.open.update((v) => !v);
      this.query.set('');
      this.active.set(0);
      return;
    }
    if (!this.open()) return;

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        this.close();
        break;
      case 'ArrowDown':
        event.preventDefault();
        this.move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.move(-1);
        break;
      case 'Enter': {
        event.preventDefault();
        const match = this.matches()[this.active()];
        if (match) this.run(match.command);
        break;
      }
    }
  }

  onQueryChange(value: string) {
    this.query.set(value);
    // Any keystroke changes the result set, so the old highlight index is
    // meaningless — reset rather than leaving it pointing at a new command.
    this.active.set(0);
  }

  run(command: Command) {
    this.close();
    command.run();
  }

  close() {
    this.open.set(false);
  }

  private move(delta: number) {
    const count = this.matches().length;
    if (count === 0) return;
    this.active.update((i) => (i + delta + count) % count);
  }

  private go(path: string) {
    void this.router.navigateByUrl(path);
  }
}
