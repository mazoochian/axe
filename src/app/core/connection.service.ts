import { Injectable, PLATFORM_ID, afterNextRender, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const STORAGE_KEY = 'axe.connection';

export interface AxeConnection {
  baseUrl: string;
  token: string;
}

function load(): AxeConnection | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AxeConnection;
    if (!parsed?.baseUrl || !parsed?.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * `ready` only flips to true in a post-hydration browser tick (afterNextRender),
 * so the server render and the client's first render both show the same blank
 * shell — avoiding a hydration mismatch between "not connected yet" and
 * whatever localStorage actually holds.
 */
@Injectable({ providedIn: 'root' })
export class ConnectionService {
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly conn = signal<AxeConnection | null>(null);
  readonly ready = signal(false);

  constructor() {
    if (this.isBrowser) {
      afterNextRender(() => {
        this.conn.set(load());
        this.ready.set(true);
      });
    }
  }

  connect(next: AxeConnection) {
    if (!this.isBrowser) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    this.conn.set(next);
  }

  disconnect() {
    if (!this.isBrowser) return;
    window.localStorage.removeItem(STORAGE_KEY);
    this.conn.set(null);
  }
}
