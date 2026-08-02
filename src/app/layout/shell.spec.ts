import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AxeApiService } from '../core/axe-api.service';
import { ConnectionService } from '../core/connection.service';
import { ShellComponent } from './shell';

/** ThemeService reads matchMedia during its afterNextRender hook; jsdom's
 * matchMedia is unreliable across environments, so stub it deterministically
 * (see theme.service.spec.ts for the same pattern). */
function mockMatchMedia(matches: boolean) {
  window.matchMedia = () =>
    ({ matches, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
}

describe('ShellComponent', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    mockMatchMedia(true);
  });

  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  /** Persist a connection to storage *before* TestBed/ConnectionService
   * exist, so ConnectionService's afterNextRender-driven load() (which
   * fires during the fixture's first detectChanges()) picks it up —
   * mirroring how a real page load restores a session, rather than
   * fighting that load() call by writing the signal directly. */
  function seedConnection(baseUrl: string, token: string) {
    window.localStorage.setItem('axe.connection', JSON.stringify({ baseUrl, token }));
  }

  function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    // Avoid real network calls from the embedded <app-connect> probe.
    TestBed.inject(AxeApiService);
    return TestBed.inject(ConnectionService);
  }

  async function create() {
    const fixture = TestBed.createComponent(ShellComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('shows the connect screen when there is no active connection', async () => {
    setup();
    const fixture = await create();
    expect(fixture.nativeElement.querySelector('app-connect')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('nav')).toBeNull();
  });

  it('shows the nav shell once connected', async () => {
    seedConnection('https://matrix.example.com', 't');
    setup();
    const fixture = await create();
    expect(fixture.nativeElement.querySelector('app-connect')).toBeNull();
    expect(fixture.nativeElement.querySelector('nav')).not.toBeNull();
  });

  it('shows the host label without the scheme', async () => {
    seedConnection('https://matrix.example.com', 't');
    setup();
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('matrix.example.com');
    expect(fixture.nativeElement.textContent).not.toContain('https://matrix.example.com');
  });

  it('defaults to the system theme and shows a matching icon', async () => {
    seedConnection('https://matrix.example.com', 't');
    setup();
    const fixture = await create();
    // matchMedia is stubbed to prefer dark, and the default preference is
    // 'system', so the dark class should be applied either way.
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(fixture.nativeElement.querySelector('[aria-label^="Theme: System"]')).not.toBeNull();
  });

  it('cycles theme preference system -> light -> dark -> system on click, persisting each step', async () => {
    seedConnection('https://matrix.example.com', 't');
    setup();
    const fixture = await create();
    const themeBtn: HTMLButtonElement = fixture.nativeElement.querySelector('[aria-label^="Theme:"]');

    themeBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(window.localStorage.getItem('axe.theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    themeBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(window.localStorage.getItem('axe.theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    themeBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(window.localStorage.getItem('axe.theme')).toBe('system');
  });

  it('respects a persisted light theme on load', async () => {
    window.localStorage.setItem('axe.theme', 'light');
    seedConnection('https://matrix.example.com', 't');
    setup();
    await create();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('disconnect() clears the active connection and shows the connect screen again', async () => {
    seedConnection('https://matrix.example.com', 't');
    const connection = setup();
    const fixture = await create();
    expect(fixture.nativeElement.querySelector('nav')).not.toBeNull();

    fixture.componentInstance.disconnect();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(connection.conn()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-connect')).not.toBeNull();
  });
});
