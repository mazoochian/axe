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
});
