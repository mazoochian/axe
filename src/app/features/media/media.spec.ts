import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { ToastService } from '../../core/toast.service';
import { MediaComponent, parseMxc } from './media';

describe('parseMxc', () => {
  it('splits a well-formed mxc URI', () => {
    expect(parseMxc('mxc://example.com/AbCdEf123')).toEqual({
      serverName: 'example.com',
      mediaId: 'AbCdEf123',
    });
  });

  it('tolerates surrounding whitespace and an uppercase scheme', () => {
    expect(parseMxc('  MXC://example.com/xyz  ')).toEqual({
      serverName: 'example.com',
      mediaId: 'xyz',
    });
  });

  it('stops at a query string or fragment', () => {
    expect(parseMxc('mxc://example.com/xyz?width=32')?.mediaId).toBe('xyz');
    expect(parseMxc('mxc://example.com/xyz#frag')?.mediaId).toBe('xyz');
  });

  it('returns null for anything that is not an mxc URI', () => {
    expect(parseMxc('example.com')).toBeNull();
    expect(parseMxc('https://example.com/xyz')).toBeNull();
    expect(parseMxc('mxc://example.com')).toBeNull();
    expect(parseMxc('')).toBeNull();
  });
});

describe('MediaComponent', () => {
  let api: AxeApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    api = TestBed.inject(AxeApiService);
    TestBed.inject(ConnectionService).conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(MediaComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  async function settle(fixture: Awaited<ReturnType<typeof create>>) {
    fixture.detectChanges();
    await fixture.whenStable();
    // A component's own async method (submit(), ...) isn't tracked by
    // Angular's PendingTasks the way resource() loaders are, so
    // whenStable() can resolve before its .then()/.catch() continuation has
    // actually run. A macrotask flush guarantees any already-queued
    // microtask has drained before DOM/service state is inspected.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Find a top-level action button by its label, ignoring anything
   * inside the confirm dialog (which reuses the same words) and the
   * copy/catalogue buttons that appear once the form is filled. Selecting
   * by meaning rather than DOM position keeps these specs from breaking
   * every time the page gains a control. */
  function actionButton(
    fixture: Awaited<ReturnType<typeof create>>,
    label: string,
  ): HTMLButtonElement {
    return Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === label && !b.closest('app-confirm-dialog'),
    )!;
  }

  function confirmButton(
    fixture: Awaited<ReturnType<typeof create>>,
    label: string,
  ): HTMLButtonElement {
    return Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === label)!;
  }

  function fillForm(fixture: Awaited<ReturnType<typeof create>>, server: string, mediaId: string) {
    const [serverInput, mediaInput]: HTMLInputElement[] = fixture.nativeElement.querySelectorAll('input');
    serverInput.value = server;
    serverInput.dispatchEvent(new Event('input'));
    mediaInput.value = mediaId;
    mediaInput.dispatchEvent(new Event('input'));
  }

  it('disables both action buttons until both fields are filled', async () => {
    const fixture = await create();
    expect(actionButton(fixture, 'Quarantine').disabled).toBe(true);
    expect(actionButton(fixture, 'Release').disabled).toBe(true);

    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    expect(actionButton(fixture, 'Quarantine').disabled).toBe(false);
    expect(actionButton(fixture, 'Release').disabled).toBe(false);
  });

  it('quarantines media through the confirm dialog', async () => {
    const spy = vi.spyOn(api, 'setMediaQuarantine').mockResolvedValue({});
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    actionButton(fixture, 'Quarantine').click();
    await settle(fixture);

    expect(fixture.nativeElement.textContent).toContain('mxc://example.com/abc123');

    confirmButton(fixture, 'Quarantine').click();
    await settle(fixture);

    expect(spy).toHaveBeenCalledWith('example.com', 'abc123', true);
  });

  it('releases media from quarantine through the confirm dialog', async () => {
    const spy = vi.spyOn(api, 'setMediaQuarantine').mockResolvedValue({});
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    actionButton(fixture, 'Release').click();
    await settle(fixture);

    confirmButton(fixture, 'Release').click();
    await settle(fixture);

    expect(spy).toHaveBeenCalledWith('example.com', 'abc123', false);
  });

  it('toasts an error and does not close the dialog on failure', async () => {
    vi.spyOn(api, 'setMediaQuarantine').mockRejectedValue(new AxeError('not found', 404));
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    actionButton(fixture, 'Quarantine').click();
    await settle(fixture);

    confirmButton(fixture, 'Quarantine').click();
    await settle(fixture);

    expect(TestBed.inject(ToastService).toasts()[0]?.message).toBe('not found');
    expect(fixture.componentInstance.pending()).toBe(true);
  });

  it('drops the connection on an auth failure', async () => {
    vi.spyOn(api, 'setMediaQuarantine').mockRejectedValue(new AxeError('nope', 401));
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    actionButton(fixture, 'Quarantine').click();
    await settle(fixture);
    confirmButton(fixture, 'Quarantine').click();
    await settle(fixture);

    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });

  it('splits a whole mxc URI pasted into the media id field', async () => {
    const fixture = await create();
    const mediaInput: HTMLInputElement = fixture.nativeElement.querySelector('#media');
    mediaInput.value = 'mxc://pasted.example/QwErTy';
    mediaInput.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(fixture.componentInstance.serverName()).toBe('pasted.example');
    expect(fixture.componentInstance.mediaId()).toBe('QwErTy');
  });

  it('splits a whole mxc URI pasted into the server field too', async () => {
    const fixture = await create();
    const serverInput: HTMLInputElement = fixture.nativeElement.querySelector('#server');
    serverInput.value = 'mxc://pasted.example/QwErTy';
    serverInput.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(fixture.componentInstance.serverName()).toBe('pasted.example');
    expect(fixture.componentInstance.mediaId()).toBe('QwErTy');
  });

  it('records a successful action in the session log', async () => {
    vi.spyOn(api, 'setMediaQuarantine').mockResolvedValue({});
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    actionButton(fixture, 'Quarantine').click();
    await settle(fixture);
    confirmButton(fixture, 'Quarantine').click();
    await settle(fixture);

    expect(fixture.componentInstance.log()).toHaveLength(1);
    expect(fixture.componentInstance.log()[0]).toMatchObject({
      mxc: 'mxc://example.com/abc123',
      quarantined: true,
    });
  });

  it('does not log an action that failed', async () => {
    vi.spyOn(api, 'setMediaQuarantine').mockRejectedValue(new AxeError('not found', 404));
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    actionButton(fixture, 'Quarantine').click();
    await settle(fixture);
    confirmButton(fixture, 'Quarantine').click();
    await settle(fixture);

    expect(fixture.componentInstance.log()).toHaveLength(0);
  });
});
