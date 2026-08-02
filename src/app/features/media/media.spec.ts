import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { ToastService } from '../../core/toast.service';
import { MediaComponent } from './media';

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

  function fillForm(fixture: Awaited<ReturnType<typeof create>>, server: string, mediaId: string) {
    const [serverInput, mediaInput]: HTMLInputElement[] = fixture.nativeElement.querySelectorAll('input');
    serverInput.value = server;
    serverInput.dispatchEvent(new Event('input'));
    mediaInput.value = mediaId;
    mediaInput.dispatchEvent(new Event('input'));
  }

  it('disables both action buttons until both fields are filled', async () => {
    const fixture = await create();
    const buttons: HTMLButtonElement[] = fixture.nativeElement.querySelectorAll('button');
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[1].disabled).toBe(true);

    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    expect(buttons[0].disabled).toBe(false);
    expect(buttons[1].disabled).toBe(false);
  });

  it('quarantines media through the confirm dialog', async () => {
    const spy = vi.spyOn(api, 'setMediaQuarantine').mockResolvedValue({});
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    const [quarantineBtn] = fixture.nativeElement.querySelectorAll('button');
    quarantineBtn.click();
    await settle(fixture);

    expect(fixture.nativeElement.textContent).toContain('mxc://example.com/abc123');

    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Quarantine')!;
    confirmBtn.click();
    await settle(fixture);

    expect(spy).toHaveBeenCalledWith('example.com', 'abc123', true);
  });

  it('releases media from quarantine through the confirm dialog', async () => {
    const spy = vi.spyOn(api, 'setMediaQuarantine').mockResolvedValue({});
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    const [, releaseBtn] = fixture.nativeElement.querySelectorAll('button');
    releaseBtn.click();
    await settle(fixture);

    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Release')!;
    confirmBtn.click();
    await settle(fixture);

    expect(spy).toHaveBeenCalledWith('example.com', 'abc123', false);
  });

  it('toasts an error and does not close the dialog on failure', async () => {
    vi.spyOn(api, 'setMediaQuarantine').mockRejectedValue(new AxeError('not found', 404));
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    const [quarantineBtn] = fixture.nativeElement.querySelectorAll('button');
    quarantineBtn.click();
    await settle(fixture);

    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Quarantine')!;
    confirmBtn.click();
    await settle(fixture);

    expect(TestBed.inject(ToastService).toasts()[0]?.message).toBe('not found');
    expect(fixture.componentInstance.pending()).toBe(true);
  });

  it('drops the connection on an auth failure', async () => {
    vi.spyOn(api, 'setMediaQuarantine').mockRejectedValue(new AxeError('nope', 401));
    const fixture = await create();
    fillForm(fixture, 'example.com', 'abc123');
    await settle(fixture);

    const [quarantineBtn] = fixture.nativeElement.querySelectorAll('button');
    quarantineBtn.click();
    await settle(fixture);
    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Quarantine')!;
    confirmBtn.click();
    await settle(fixture);

    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });
});
