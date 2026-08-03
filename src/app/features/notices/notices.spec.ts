import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { ToastService } from '../../core/toast.service';
import { NoticesComponent } from './notices';

describe('NoticesComponent', () => {
  let api: AxeApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    api = TestBed.inject(AxeApiService);
    TestBed.inject(ConnectionService).conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(NoticesComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  async function settle(fixture: Awaited<ReturnType<typeof create>>) {
    fixture.detectChanges();
    await fixture.whenStable();
    // A component's own async method (e.g. send()) isn't tracked by
    // Angular's PendingTasks the way resource() loaders are, so
    // whenStable() can resolve before a `.then()`/`.catch()` continuation
    // triggered by a click has actually run. A macrotask flush guarantees
    // every already-queued microtask (including that continuation) has
    // drained before we inspect DOM/service state.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** The page now has template shortcut buttons ahead of the send button,
   * so these look the control up by its label rather than by being the
   * first <button> on the page. */
  function sendButton(fixture: Awaited<ReturnType<typeof create>>): HTMLButtonElement {
    return Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Send notice' && !b.closest('app-confirm-dialog'),
    )!;
  }

  function confirmSend(fixture: Awaited<ReturnType<typeof create>>): HTMLButtonElement {
    return Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Send')!;
  }

  function fillForm(fixture: Awaited<ReturnType<typeof create>>, userId: string, message: string) {
    const userInput: HTMLInputElement = fixture.nativeElement.querySelector('#userId');
    const messageInput: HTMLTextAreaElement = fixture.nativeElement.querySelector('#message');
    userInput.value = userId;
    userInput.dispatchEvent(new Event('input'));
    messageInput.value = message;
    messageInput.dispatchEvent(new Event('input'));
  }

  it('keeps Send notice disabled until both a valid user id and a message are present', async () => {
    const fixture = await create();
    expect(sendButton(fixture).disabled).toBe(true);

    fillForm(fixture, 'not-a-user-id', 'hello');
    await settle(fixture);
    expect(sendButton(fixture).disabled).toBe(true);

    fillForm(fixture, '@alice:example.com', 'hello');
    await settle(fixture);
    expect(sendButton(fixture).disabled).toBe(false);
  });

  it('sends the notice through the confirm dialog and clears the message on success', async () => {
    const spy = vi.spyOn(api, 'sendServerNotice').mockResolvedValue({ event_id: '$1' });
    const fixture = await create();
    fillForm(fixture, '@alice:example.com', 'Your account will be suspended.');
    await settle(fixture);

    sendButton(fixture).click();
    await settle(fixture);

    expect(fixture.nativeElement.textContent).toContain('Your account will be suspended.');

    confirmSend(fixture).click();
    await settle(fixture);

    expect(spy).toHaveBeenCalledWith('@alice:example.com', 'Your account will be suspended.');
    expect(TestBed.inject(ToastService).toasts()[0]?.message).toBe('Notice sent ($1)');

    const messageInput: HTMLTextAreaElement = fixture.nativeElement.querySelector('#message');
    expect(messageInput.value).toBe('');
  });

  it('toasts an error and keeps the message on failure', async () => {
    vi.spyOn(api, 'sendServerNotice').mockRejectedValue(new AxeError('unknown user', 400));
    const fixture = await create();
    fillForm(fixture, '@alice:example.com', 'hello');
    await settle(fixture);

    sendButton(fixture).click();
    await settle(fixture);
    confirmSend(fixture).click();
    await settle(fixture);

    expect(TestBed.inject(ToastService).toasts()[0]?.message).toBe('unknown user');
    const messageInput: HTMLTextAreaElement = fixture.nativeElement.querySelector('#message');
    expect(messageInput.value).toBe('hello');
  });

  it('drops the connection on an auth failure', async () => {
    vi.spyOn(api, 'sendServerNotice').mockRejectedValue(new AxeError('nope', 401));
    const fixture = await create();
    fillForm(fixture, '@alice:example.com', 'hello');
    await settle(fixture);

    sendButton(fixture).click();
    await settle(fixture);
    confirmSend(fixture).click();
    await settle(fixture);

    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });
});
