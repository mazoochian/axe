import { Injectable, PLATFORM_ID, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const STORAGE_KEY = 'axe.theme';

export type ThemePreference = 'light' | 'dark' | 'system';

function loadPreference(): ThemePreference {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    return 'system';
  } catch {
    return 'system';
  }
}

/**
 * Tracks the user's appearance preference (light / dark / follow the OS)
 * and reflects it onto `<html class="dark">`. `preference` defaults to
 * 'system' — matching index.html's server-rendered `class="dark"` guess
 * keeps the common case flash-free; anyone who actually prefers light (or
 * has previously chosen an explicit mode) gets corrected right after
 * hydration, same tradeoff ConnectionService already makes for `ready`.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly preference = signal<ThemePreference>('system');
  private readonly systemPrefersDark = signal(true);

  readonly effectiveDark = computed(() =>
    this.preference() === 'system' ? this.systemPrefersDark() : this.preference() === 'dark',
  );

  constructor() {
    if (!this.isBrowser) return;

    afterNextRender(() => {
      this.preference.set(loadPreference());

      const media = window.matchMedia('(prefers-color-scheme: dark)');
      this.systemPrefersDark.set(media.matches);
      media.addEventListener('change', (e) => this.systemPrefersDark.set(e.matches));
    });

    // Registered synchronously in the constructor (a valid injection
    // context) but its body only ever runs in the browser, since the
    // early `return` above skips this entirely during SSR.
    effect(() => {
      document.documentElement.classList.toggle('dark', this.effectiveDark());
    });
  }

  setPreference(next: ThemePreference) {
    this.preference.set(next);
    if (this.isBrowser) {
      window.localStorage.setItem(STORAGE_KEY, next);
    }
  }
}
