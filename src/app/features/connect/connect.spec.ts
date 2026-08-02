import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { ConnectComponent } from './connect';

describe('ConnectComponent', () => {
  let api: AxeApiService;
  let connection: ConnectionService;

  beforeEach(() => {
    window.localStorage.clear();
    TestBed.configureTestingModule({});
    api = TestBed.inject(AxeApiService);
    connection = TestBed.inject(ConnectionService);
  });

  async function create() {
    const fixture = TestBed.createComponent(ConnectComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  function fillForm(fixture: Awaited<ReturnType<typeof create>>, url: string, token: string) {
    const urlInput: HTMLInputElement = fixture.nativeElement.querySelector('#baseUrl');
    const tokenInput: HTMLTextAreaElement = fixture.nativeElement.querySelector('#token');
    urlInput.value = url;
    urlInput.dispatchEvent(new Event('input'));
    tokenInput.value = token;
    tokenInput.dispatchEvent(new Event('input'));
  }

  async function submit(fixture: Awaited<ReturnType<typeof create>>) {
    // Calling the handler directly (rather than dispatching a DOM 'submit'
    // event) lets us `await` its actual async completion instead of racing
    // fixture.whenStable(), which only tracks Angular's PendingTasks and
    // won't wait for a plain, un-tracked promise chain inside a component
    // method to finish rejecting/resolving.
    await fixture.componentInstance.onSubmit(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('probes listUsers and connects on success', async () => {
    const fixture = await create();
    const spy = vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 0, next_token: null });
    fillForm(fixture, '  https://matrix.example.com/  ', '  tok  ');
    await submit(fixture);

    expect(spy).toHaveBeenCalledWith(
      { limit: 1 },
      { baseUrl: 'https://matrix.example.com', token: 'tok' },
    );
    expect(connection.conn()).toEqual({ baseUrl: 'https://matrix.example.com', token: 'tok' });
  });

  it('shows the AxeError message and does not connect on failure', async () => {
    const fixture = await create();
    vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('This account is not a server admin.', 403));
    fillForm(fixture, 'https://matrix.example.com', 'tok');
    await submit(fixture);

    expect(connection.conn()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('This account is not a server admin.');
  });

  it('shows a generic message for a non-AxeError failure (e.g. network/CORS)', async () => {
    const fixture = await create();
    vi.spyOn(api, 'listUsers').mockRejectedValue(new TypeError('Failed to fetch'));
    fillForm(fixture, 'https://matrix.example.com', 'tok');
    await submit(fixture);

    expect(connection.conn()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain(
      'Could not reach the homeserver. Check the base URL and CORS settings.',
    );
  });

  it('disables the submit button while the probe is in flight', async () => {
    const fixture = await create();
    let resolveProbe!: (v: { users: never[]; total: number; next_token: null }) => void;
    vi.spyOn(api, 'listUsers').mockReturnValue(
      new Promise((resolve) => {
        resolveProbe = resolve;
      }),
    );
    fillForm(fixture, 'https://matrix.example.com', 'tok');

    const submitPromise = fixture.componentInstance.onSubmit(new Event('submit'));
    fixture.detectChanges();
    await fixture.whenStable();

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(button.disabled).toBe(true);

    resolveProbe({ users: [], total: 0, next_token: null });
    await submitPromise;
    fixture.detectChanges();
    await fixture.whenStable();
    expect(button.disabled).toBe(false);
  });

  describe('remembering a connection', () => {
    it('saves a profile on successful connect when "remember" is checked', async () => {
      const fixture = await create();
      vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 0, next_token: null });
      fillForm(fixture, 'https://matrix.example.com', 'tok');

      const rememberBox: HTMLInputElement = fixture.nativeElement.querySelector('input[name="remember"]');
      rememberBox.checked = true;
      rememberBox.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      await fixture.whenStable();

      const labelInput: HTMLInputElement = fixture.nativeElement.querySelector(
        'input[name="rememberLabel"]',
      );
      labelInput.value = 'Prod';
      labelInput.dispatchEvent(new Event('input'));

      await submit(fixture);

      expect(connection.profiles()).toEqual([
        expect.objectContaining({ label: 'Prod', baseUrl: 'https://matrix.example.com', token: 'tok' }),
      ]);
    });

    it('does not save a profile when "remember" is left unchecked', async () => {
      const fixture = await create();
      vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 0, next_token: null });
      fillForm(fixture, 'https://matrix.example.com', 'tok');
      await submit(fixture);

      expect(connection.profiles()).toEqual([]);
    });
  });

  describe('saved homeservers quick-connect', () => {
    it('lists saved profiles above the form', async () => {
      connection.saveProfile('Prod', { baseUrl: 'https://matrix.example.com', token: 'tok' });
      const fixture = await create();
      expect(fixture.nativeElement.textContent).toContain('Prod');
      expect(fixture.nativeElement.textContent).toContain('https://matrix.example.com');
    });

    it('re-probes and connects when a saved profile\'s Connect button is clicked', async () => {
      const spy = vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 0, next_token: null });
      connection.saveProfile('Prod', { baseUrl: 'https://matrix.example.com', token: 'tok' });
      const fixture = await create();

      const connectBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Connect',
      )!;
      await fixture.componentInstance.connectSaved(connection.profiles()[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(spy).toHaveBeenCalledWith(
        { limit: 1 },
        { baseUrl: 'https://matrix.example.com', token: 'tok' },
      );
      expect(connection.conn()).toEqual({ baseUrl: 'https://matrix.example.com', token: 'tok' });
      void connectBtn;
    });

    it('shows an inline error and does not connect if the saved token no longer validates', async () => {
      vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('revoked', 401));
      connection.saveProfile('Prod', { baseUrl: 'https://matrix.example.com', token: 'stale' });
      const fixture = await create();

      await fixture.componentInstance.connectSaved(connection.profiles()[0]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(connection.conn()).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('revoked');
    });

    it('removes a saved profile from the list', async () => {
      const saved = connection.saveProfile('Prod', { baseUrl: 'https://matrix.example.com', token: 'tok' });
      const fixture = await create();

      fixture.componentInstance.removeSaved(saved.id);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(connection.profiles()).toEqual([]);
      expect(fixture.nativeElement.textContent).not.toContain('Prod');
    });
  });
});
