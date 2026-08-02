import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { ThemeService } from '../../core/theme.service';
import { SettingsComponent } from './settings';

function mockMatchMedia(matches: boolean) {
  window.matchMedia = () =>
    ({ matches, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList;
}

describe('SettingsComponent', () => {
  let api: AxeApiService;
  let connection: ConnectionService;

  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    mockMatchMedia(true);
    TestBed.configureTestingModule({});
    api = TestBed.inject(AxeApiService);
    connection = TestBed.inject(ConnectionService);
    // Use connect() (persists to localStorage), not conn.set(): the first
    // fixture render flushes ConnectionService's afterNextRender hook,
    // which reloads `conn`/`profiles` from storage and would silently
    // clobber a signal written directly before that point. See
    // connection.service.ts's `ready`/afterNextRender doc comment and
    // shell.spec.ts's seedConnection() for the same issue.
    connection.connect({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(SettingsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  async function settle(fixture: Awaited<ReturnType<typeof create>>) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  describe('appearance', () => {
    it('highlights the active theme option and switches on click', async () => {
      const fixture = await create();
      const theme = TestBed.inject(ThemeService);
      expect(theme.preference()).toBe('system');

      const buttons = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button'));
      const lightBtn = buttons.find((b) => b.textContent?.trim() === 'Light')!;
      lightBtn.click();
      await settle(fixture);

      expect(theme.preference()).toBe('light');
      expect(window.localStorage.getItem('axe.theme')).toBe('light');
    });
  });

  describe('current connection', () => {
    it('offers to save the current connection when it is not already saved', async () => {
      const fixture = await create();
      expect(fixture.nativeElement.textContent).toContain('https://hs.example');
      const saveBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('Save this connection'),
      );
      expect(saveBtn).toBeTruthy();

      saveBtn!.click();
      await settle(fixture);

      expect(connection.profiles()).toEqual([
        expect.objectContaining({ baseUrl: 'https://hs.example', token: 't' }),
      ]);
      expect(fixture.nativeElement.textContent).not.toContain('Save this connection');
    });
  });

  describe('saved homeservers', () => {
    it('shows an empty state with no saved profiles', async () => {
      connection.disconnect();
      const fixture = await create();
      expect(fixture.nativeElement.textContent).toContain('No saved homeservers yet.');
    });

    it('lists saved profiles and marks the active one', async () => {
      connection.saveProfile('Prod', { baseUrl: 'https://hs.example', token: 't' });
      connection.saveProfile('Staging', { baseUrl: 'https://staging.example', token: 's' });
      const fixture = await create();

      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Prod');
      expect(text).toContain('Staging');
      expect(text).toContain('active');
    });

    it('switches to a saved profile after re-validating it', async () => {
      const spy = vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 0, next_token: null });
      const saved = connection.saveProfile('Staging', { baseUrl: 'https://staging.example', token: 's' });
      const fixture = await create();

      const connectBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Connect',
      )!;
      connectBtn.click();
      await settle(fixture);

      expect(spy).toHaveBeenCalledWith({ limit: 1 }, { baseUrl: 'https://staging.example', token: 's' });
      expect(connection.conn()).toEqual({ baseUrl: 'https://staging.example', token: 's' });
      void saved;
    });

    it('shows an inline error and leaves the current (unrelated) connection intact if a saved token no longer validates', async () => {
      // The listUsers rejection here describes the *candidate* profile
      // being switched to (401), not the currently active connection —
      // switchTo() must NOT route this through AuthErrorHandlerService,
      // which would otherwise disconnect the unrelated, still-good active
      // session just because a different saved credential turned out to
      // be stale. Was a real bug here: an earlier version of this test
      // asserted connection.conn() went null, i.e. it pinned the buggy
      // behavior instead of catching it.
      vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('revoked', 401));
      connection.saveProfile('Staging', { baseUrl: 'https://staging.example', token: 'bad' });
      const fixture = await create();

      const connectBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Connect',
      )!;
      connectBtn.click();
      await settle(fixture);

      expect(connection.conn()).toEqual({ baseUrl: 'https://hs.example', token: 't' });
      expect(fixture.nativeElement.textContent).toContain('revoked');
    });

    it('removes a saved profile through the confirm dialog', async () => {
      const saved = connection.saveProfile('Staging', { baseUrl: 'https://staging.example', token: 's' });
      const fixture = await create();

      const removeBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('Remove'),
      )!;
      removeBtn.click();
      await settle(fixture);

      const confirmBtn = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
      ).find((b) => b.textContent?.trim() === 'Remove')!;
      confirmBtn.click();
      await settle(fixture);

      expect(connection.profiles()).toEqual([]);
      void saved;
    });
  });

  describe('add a homeserver', () => {
    function fillAddForm(
      fixture: Awaited<ReturnType<typeof create>>,
      label: string,
      baseUrl: string,
      token: string,
    ) {
      const labelInput: HTMLInputElement = fixture.nativeElement.querySelector('#newLabel');
      const urlInput: HTMLInputElement = fixture.nativeElement.querySelector('#newBaseUrl');
      const tokenInput: HTMLInputElement = fixture.nativeElement.querySelector('#newToken');
      labelInput.value = label;
      labelInput.dispatchEvent(new Event('input'));
      urlInput.value = baseUrl;
      urlInput.dispatchEvent(new Event('input'));
      tokenInput.value = token;
      tokenInput.dispatchEvent(new Event('input'));
    }

    it('validates via listUsers before saving a new profile', async () => {
      const spy = vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 0, next_token: null });
      const fixture = await create();
      fillAddForm(fixture, 'Staging', 'https://staging.example', 's3cret');
      await settle(fixture);

      const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
      await fixture.componentInstance.addProfile(new Event('submit'));
      await settle(fixture);

      expect(spy).toHaveBeenCalledWith(
        { limit: 1 },
        { baseUrl: 'https://staging.example', token: 's3cret' },
      );
      expect(connection.profiles()).toEqual([
        expect.objectContaining({ label: 'Staging', baseUrl: 'https://staging.example', token: 's3cret' }),
      ]);
      void form;
    });

    it('shows an inline error and does not save on a failed probe', async () => {
      vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('not a server admin', 403));
      const fixture = await create();
      fillAddForm(fixture, '', 'https://staging.example', 'bad-token');
      await settle(fixture);

      await fixture.componentInstance.addProfile(new Event('submit'));
      await settle(fixture);

      expect(connection.profiles()).toEqual([]);
      expect(fixture.nativeElement.textContent).toContain('not a server admin');
    });
  });
});
