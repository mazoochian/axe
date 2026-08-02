import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ThemeService } from './theme.service';

const STORAGE_KEY = 'axe.theme';

@Component({ selector: 'test-host', template: '' })
class HostComponent {}

/** Creating (and rendering) a component is what flushes afterNextRender
 * callbacks — see connection.service.spec.ts for the same pattern. */
function createServiceWithRender(): ThemeService {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  return TestBed.inject(ThemeService);
}

function mockMatchMedia(matches: boolean) {
  const listeners: Array<(e: { matches: boolean }) => void> = [];
  const mql = {
    matches,
    addEventListener: (_: string, listener: (e: { matches: boolean }) => void) => {
      listeners.push(listener);
    },
    removeEventListener: () => {},
  };
  window.matchMedia = () => mql as unknown as MediaQueryList;
  return {
    fireChange: (next: boolean) => listeners.forEach((l) => l({ matches: next })),
  };
}

describe('ThemeService', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('defaults to "system" with no stored preference', async () => {
    mockMatchMedia(false);
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.preference()).toBe('system');
  });

  it('loads a persisted explicit preference', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'light');
    mockMatchMedia(true);
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.preference()).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('ignores a malformed stored value and falls back to system', async () => {
    window.localStorage.setItem(STORAGE_KEY, 'not-a-real-theme');
    mockMatchMedia(false);
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.preference()).toBe('system');
  });

  it('system mode follows the OS media query, including live changes', async () => {
    const media = mockMatchMedia(false);
    window.localStorage.setItem(STORAGE_KEY, 'system');
    createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    media.fireChange(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('setPreference("dark") persists and applies regardless of system preference', async () => {
    mockMatchMedia(false);
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));

    service.setPreference('dark');
    await new Promise((r) => setTimeout(r, 0));

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('dark');
  });

  it('setPreference("light") persists and applies regardless of system preference', async () => {
    mockMatchMedia(true);
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));

    service.setPreference('light');
    await new Promise((r) => setTimeout(r, 0));

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('light');
  });
});
