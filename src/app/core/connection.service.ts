import { Injectable, PLATFORM_ID, afterNextRender, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const STORAGE_KEY = 'axe.connection';
const PROFILES_KEY = 'axe.profiles';

export interface AxeConnection {
  baseUrl: string;
  token: string;
}

/** A saved, named homeserver credential — an "address book" entry, kept
 * distinct from `conn` (the one currently live). Letting an admin save
 * several of these means switching homeservers doesn't require re-typing
 * an access token every time. */
export interface HomeserverProfile extends AxeConnection {
  id: string;
  label: string;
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

function loadProfiles(): HomeserverProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is HomeserverProfile =>
        !!p &&
        typeof p === 'object' &&
        typeof (p as HomeserverProfile).id === 'string' &&
        typeof (p as HomeserverProfile).label === 'string' &&
        typeof (p as HomeserverProfile).baseUrl === 'string' &&
        typeof (p as HomeserverProfile).token === 'string',
    );
  } catch {
    return [];
  }
}

function makeId(): string {
  // crypto.randomUUID isn't guaranteed in every test/SSR environment.
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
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
  readonly profiles = signal<HomeserverProfile[]>([]);

  /**
   * Bumped when the data behind every list changes for a reason no
   * individual request can observe — currently only a demo-data reset.
   * List `resource()`s fold it into their params, so incrementing it
   * re-runs all of them; without it they would happily keep serving rows
   * from a server that no longer has them.
   */
  readonly dataVersion = signal(0);

  constructor() {
    if (this.isBrowser) {
      afterNextRender(() => {
        this.conn.set(load());
        this.profiles.set(loadProfiles());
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

  bumpDataVersion() {
    this.dataVersion.update((v) => v + 1);
  }

  /**
   * Save (or, if the same baseUrl+token is already saved, rename) a
   * homeserver credential for quick reconnect later. Does not itself
   * change the active connection — callers that also want to switch to
   * it should follow up with `connect()`.
   */
  saveProfile(label: string, connection: AxeConnection): HomeserverProfile {
    const trimmedLabel = label.trim() || connection.baseUrl.replace(/^https?:\/\//, '');
    const existing = this.profiles().find(
      (p) => p.baseUrl === connection.baseUrl && p.token === connection.token,
    );
    const saved: HomeserverProfile = existing
      ? { ...existing, label: trimmedLabel }
      : { id: makeId(), label: trimmedLabel, baseUrl: connection.baseUrl, token: connection.token };
    const list = existing
      ? this.profiles().map((p) => (p.id === existing.id ? saved : p))
      : [...this.profiles(), saved];
    this.persistProfiles(list);
    return saved;
  }

  removeProfile(id: string) {
    this.persistProfiles(this.profiles().filter((p) => p.id !== id));
  }

  /** Switch the active connection to a saved profile's credentials. */
  connectToProfile(id: string) {
    const profile = this.profiles().find((p) => p.id === id);
    if (profile) this.connect({ baseUrl: profile.baseUrl, token: profile.token });
  }

  private persistProfiles(list: HomeserverProfile[]) {
    this.profiles.set(list);
    if (this.isBrowser) window.localStorage.setItem(PROFILES_KEY, JSON.stringify(list));
  }
}
