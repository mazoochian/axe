import { provideRouter, Router } from '@angular/router';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConnectionService } from '../core/connection.service';
import { DEMO_BASE_URL, DEMO_TOKEN, DemoService } from '../core/demo/demo.service';
import { ThemeService } from '../core/theme.service';
import { CommandPaletteComponent, fuzzyScore } from './command-palette';

function mockMatchMedia(matches: boolean) {
  window.matchMedia = () =>
    ({
      matches,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
}

describe('fuzzyScore', () => {
  it('matches an exact substring', () => {
    expect(fuzzyScore('Server notices', 'notices')).not.toBeNull();
  });

  it('matches a non-contiguous subsequence', () => {
    expect(fuzzyScore('Server notices', 'srvnot')).not.toBeNull();
  });

  it('rejects characters that are not present in order', () => {
    expect(fuzzyScore('Server notices', 'zzz')).toBeNull();
    // Right letters, wrong order.
    expect(fuzzyScore('Users', 'sru')).toBeNull();
  });

  it('is case-insensitive', () => {
    expect(fuzzyScore('Media quarantine', 'MEDIA')).not.toBeNull();
  });

  it('treats an empty needle as a match', () => {
    expect(fuzzyScore('anything', '')).toBe(0);
  });

  it('scores a contiguous match better than a scattered one', () => {
    const contiguous = fuzzyScore('Dashboard', 'dash')!;
    const scattered = fuzzyScore('Dashboard', 'dsbd')!;
    expect(contiguous).toBeLessThan(scattered);
  });
});

describe('CommandPaletteComponent', () => {
  let fixture: ComponentFixture<CommandPaletteComponent>;
  let palette: CommandPaletteComponent;

  function press(key: string, opts: KeyboardEventInit = {}) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...opts }));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    window.localStorage.clear();
    mockMatchMedia(true);
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(ThemeService);
    fixture = TestBed.createComponent(CommandPaletteComponent);
    palette = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('is closed until the hotkey is pressed', () => {
    expect(palette.open()).toBe(false);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });

  it('opens on Ctrl+K and closes on a second press', () => {
    press('k', { ctrlKey: true });
    expect(palette.open()).toBe(true);
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).not.toBeNull();

    press('k', { ctrlKey: true });
    expect(palette.open()).toBe(false);
  });

  it('opens on Cmd+K for macOS', () => {
    press('k', { metaKey: true });
    expect(palette.open()).toBe(true);
  });

  it('ignores a bare k', () => {
    press('k');
    expect(palette.open()).toBe(false);
  });

  it('closes on Escape', () => {
    press('k', { ctrlKey: true });
    press('Escape');
    expect(palette.open()).toBe(false);
  });

  it('filters the command list as the query changes', () => {
    press('k', { ctrlKey: true });
    const all = palette.grouped().flatMap((g) => g.items).length;

    palette.onQueryChange('rooms');
    fixture.detectChanges();

    const filtered = palette.grouped().flatMap((g) => g.items);
    expect(filtered.length).toBeLessThan(all);
    expect(filtered[0].command.label).toBe('Rooms');
  });

  it('shows an empty state when nothing matches', () => {
    press('k', { ctrlKey: true });
    palette.onQueryChange('zzzzzz');
    fixture.detectChanges();

    expect(palette.grouped()).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('No commands match');
  });

  it('resets the highlight when the query changes', () => {
    press('k', { ctrlKey: true });
    press('ArrowDown');
    press('ArrowDown');
    expect(palette.active()).toBe(2);

    palette.onQueryChange('u');
    fixture.detectChanges();
    expect(palette.active()).toBe(0);
  });

  it('wraps the highlight at both ends', () => {
    press('k', { ctrlKey: true });
    const count = palette.grouped().flatMap((g) => g.items).length;

    press('ArrowUp');
    expect(palette.active()).toBe(count - 1);

    press('ArrowDown');
    expect(palette.active()).toBe(0);
  });

  it('runs the highlighted command on Enter and closes', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    press('k', { ctrlKey: true });
    palette.onQueryChange('rooms');
    fixture.detectChanges();
    press('Enter');

    expect(navigate).toHaveBeenCalledWith('/rooms');
    expect(palette.open()).toBe(false);
  });

  it('applies a theme command', () => {
    const theme = TestBed.inject(ThemeService);
    press('k', { ctrlKey: true });
    palette.onQueryChange('appearance light');
    fixture.detectChanges();
    press('Enter');

    expect(theme.preference()).toBe('light');
  });

  it('does not swallow arrow keys while closed', () => {
    press('ArrowDown');
    expect(palette.active()).toBe(0);
    expect(palette.open()).toBe(false);
  });

  it('offers the demo reset only while demo mode is active', () => {
    const connection = TestBed.inject(ConnectionService);
    const demo = TestBed.inject(DemoService);
    demo.latencyMs = 0;

    press('k', { ctrlKey: true });
    const labels = () => palette.grouped().flatMap((g) => g.items.map((i) => i.command.label));
    expect(labels()).not.toContain('Reset demo data');

    connection.conn.set({ baseUrl: DEMO_BASE_URL, token: DEMO_TOKEN });
    fixture.detectChanges();
    expect(labels()).toContain('Reset demo data');
  });

  it('reset demo data bumps the data version so lists reload', () => {
    const connection = TestBed.inject(ConnectionService);
    const demo = TestBed.inject(DemoService);
    demo.latencyMs = 0;
    connection.conn.set({ baseUrl: DEMO_BASE_URL, token: DEMO_TOKEN });

    press('k', { ctrlKey: true });
    palette.onQueryChange('reset demo');
    fixture.detectChanges();

    const before = connection.dataVersion();
    press('Enter');
    expect(connection.dataVersion()).toBe(before + 1);
  });
});
