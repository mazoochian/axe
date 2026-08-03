import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminUser, AxeApiService, AxeError, UsersPage } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { UsersComponent } from './users';

function user(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    name: '@alice:example.com',
    is_guest: false,
    admin: false,
    deactivated: false,
    shadow_banned: false,
    ...overrides,
  };
}

function page(users: AdminUser[], opts: Partial<UsersPage> = {}): UsersPage {
  return { users, total: users.length, next_token: null, ...opts };
}

describe('UsersComponent', () => {
  let api: AxeApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    api = TestBed.inject(AxeApiService);
    TestBed.inject(ConnectionService).conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(UsersComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  async function settle(fixture: Awaited<ReturnType<typeof create>>) {
    fixture.detectChanges();
    await fixture.whenStable();
    // A component's own async method (deactivate(), toggleBan(), ...) isn't
    // tracked by Angular's PendingTasks the way resource() loaders are, so
    // whenStable() can resolve before its .then()/.catch() continuation has
    // actually run. A macrotask flush guarantees any already-queued
    // microtask has drained before DOM/service state is inspected.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('renders a loading state then the fetched rows', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue(page([user(), user({ name: '@bob:example.com' })]));
    const fixture = await create();
    const rowText = fixture.nativeElement.textContent;
    expect(rowText).toContain('@alice:example.com');
    expect(rowText).toContain('@bob:example.com');
  });

  it('shows an empty state when there are no matching users', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue(page([]));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('No users match.');
  });

  it('shows the error message inline on a non-auth failure', async () => {
    vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('boom', 500));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('boom');
  });

  it('blanks the table to "Loading users…" while a filter change re-fetches, then shows the new rows', async () => {
    // Documents real (if slightly unfortunate) resource() behavior: it only
    // reuses the previous stream across a reload when the new params object
    // is reference-equal (===) to the old one (see ResourceImpl.state's
    // linkedSignal in @angular/core/.../resource.ts). Since `params` here
    // is rebuilt as a fresh object literal on every change, hasValue()
    // reliably goes false during any filter/pagination-triggered reload —
    // so guarding the loading branch with `&& !usersRes.hasValue()` would
    // be a no-op, not a "keep the stale rows visible" fix. Avoiding that
    // flicker for real would need a separate last-good-value signal; not
    // done here as a quick template tweak doesn't achieve it.
    const spy = vi.spyOn(api, 'listUsers').mockResolvedValue(page([user()]));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('@alice:example.com');

    let resolveReload!: (v: UsersPage) => void;
    spy.mockReturnValue(
      new Promise((resolve) => {
        resolveReload = resolve;
      }),
    );
    const [guestsSelect] = fixture.nativeElement.querySelectorAll('select');
    guestsSelect.value = 'yes';
    guestsSelect.dispatchEvent(new Event('change'));
    // Not whenStable() here: the reload's pending resource load *is*
    // tracked by Angular's PendingTasks (unlike a plain component method),
    // so whenStable() would hang until resolveReload() is called below. A
    // bounded flush is enough to observe the mid-flight loading state.
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Loading users…');
    expect(fixture.nativeElement.textContent).not.toContain('@alice:example.com');

    resolveReload(page([user({ name: '@guest:example.com', is_guest: true })]));
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('@guest:example.com');
  });

  it('drops the connection on an auth failure', async () => {
    vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('nope', 401));
    await create();
    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });

  it('filters the current page client-side by the search box', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue(
      page([user({ name: '@alice:example.com' }), user({ name: '@bob:example.com' })]),
    );
    const fixture = await create();

    const searchInput: HTMLInputElement = fixture.nativeElement.querySelector('input');
    searchInput.value = 'ali';
    searchInput.dispatchEvent(new Event('input'));
    await settle(fixture);

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('@alice:example.com');
    expect(text).not.toContain('@bob:example.com');
  });

  it('re-queries with guests/deactivated filters and resets to page 0', async () => {
    const spy = vi.spyOn(api, 'listUsers').mockResolvedValue(page([]));
    const fixture = await create();

    const [guestsSelect] = fixture.nativeElement.querySelectorAll('select');
    guestsSelect.value = 'yes';
    guestsSelect.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(spy).toHaveBeenLastCalledWith({
      from: 0,
      limit: 50,
      guests: true,
      deactivated: undefined,
    });
  });

  it('advances and returns using next_token from the response', async () => {
    const spy = vi
      .spyOn(api, 'listUsers')
      .mockResolvedValueOnce(page([user()], { next_token: 50 }))
      .mockResolvedValueOnce(page([user({ name: '@page2:example.com' })], { next_token: null }));
    const fixture = await create();

    // Locate the pager's "Next" button by text content.
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    const next = buttons.find((b) => b.textContent?.trim() === 'Next')!;
    next.click();
    await settle(fixture);

    expect(spy).toHaveBeenLastCalledWith({ from: 50, limit: 50, guests: undefined, deactivated: undefined });
  });

  it('opens the detail dialog and loads a single user', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue(page([user()]));
    vi.spyOn(api, 'getUser').mockResolvedValue(user({ admin: true }));
    const fixture = await create();

    const detailBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Detail'),
    )!;
    detailBtn.click();
    await settle(fixture);

    expect(fixture.nativeElement.textContent).toContain('@alice:example.com');
    expect(api.getUser).toHaveBeenCalledWith('@alice:example.com');
  });

  it('shadow-bans a user through the confirm dialog', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue(page([user()]));
    const banSpy = vi.spyOn(api, 'setShadowBan').mockResolvedValue({});
    const fixture = await create();

    const banBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Shadow-ban'),
    )!;
    banBtn.click();
    await settle(fixture);

    // Scope to the dialog itself: the row action button has the same label
    // ("Shadow-ban") and would otherwise be matched first.
    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Shadow-ban')!;
    confirmBtn.click();
    await settle(fixture);

    expect(banSpy).toHaveBeenCalledWith('@alice:example.com', true);
  });

  it('deactivates a user, requiring the exact user id to be typed first', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue(page([user()]));
    const deactivateSpy = vi.spyOn(api, 'deactivateUser').mockResolvedValue({
      id_server_unbind_result: 'success',
    });
    const fixture = await create();

    const deactivateBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent?.includes('Deactivate'))!;
    deactivateBtn.click();
    await settle(fixture);

    const confirmBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Deactivate permanently',
    )!;
    expect(confirmBtn.disabled).toBe(true);

    const typeInput: HTMLInputElement = fixture.nativeElement.querySelector('app-confirm-dialog input');
    typeInput.value = '@alice:example.com';
    typeInput.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(confirmBtn.disabled).toBe(false);
    confirmBtn.click();
    await settle(fixture);

    expect(deactivateSpy).toHaveBeenCalledWith('@alice:example.com');
  });

  describe('bulk actions', () => {
    const THREE = [
      user({ name: '@a:example.com' }),
      user({ name: '@b:example.com' }),
      user({ name: '@c:example.com' }),
    ];

    it('select-all ticks every visible row, and clears on a second press', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      await settle(fixture);
      expect(c.selectedCount()).toBe(3);
      expect(c.allSelected()).toBe(true);

      c.toggleSelectAll();
      await settle(fixture);
      expect(c.selectedCount()).toBe(0);
    });

    it('reports a partial selection as indeterminate, not as all', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelect('@a:example.com');
      await settle(fixture);
      expect(c.someSelected()).toBe(true);
      expect(c.allSelected()).toBe(false);
    });

    it('only counts selected rows that are still visible after a filter', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      await settle(fixture);
      expect(c.selectedCount()).toBe(3);

      // A client-side filter hides two of them; they must stop counting
      // towards an action the admin can no longer see.
      c.search.set('@a:');
      await settle(fixture);
      expect(c.selectedCount()).toBe(1);
      expect(c.allSelected()).toBe(true);
    });

    it('shadow-bans every selected account, one request at a time', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const spy = vi.spyOn(api, 'setShadowBan').mockResolvedValue({} as never);
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      c.startBulk('ban');
      await c.runBulk();
      await settle(fixture);

      expect(spy).toHaveBeenCalledTimes(3);
      expect(spy).toHaveBeenCalledWith('@a:example.com', true);
      expect(spy).toHaveBeenCalledWith('@c:example.com', true);
      // Cleared and closed on a clean run.
      expect(c.selectedCount()).toBe(0);
      expect(c.bulkAction()).toBeNull();
    });

    it('lifts a shadow ban when the unban action is chosen', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const spy = vi.spyOn(api, 'setShadowBan').mockResolvedValue({} as never);
      const fixture = await create();

      fixture.componentInstance.toggleSelect('@b:example.com');
      fixture.componentInstance.startBulk('unban');
      await fixture.componentInstance.runBulk();

      expect(spy).toHaveBeenCalledWith('@b:example.com', false);
    });

    it('deactivates every selected account', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const spy = vi
        .spyOn(api, 'deactivateUser')
        .mockResolvedValue({ id_server_unbind_result: 'success' });
      const fixture = await create();

      fixture.componentInstance.toggleSelectAll();
      fixture.componentInstance.startBulk('deactivate');
      await fixture.componentInstance.runBulk();

      expect(spy).toHaveBeenCalledTimes(3);
    });

    it('keeps going after one failure and reports which rows failed', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const spy = vi.spyOn(api, 'setShadowBan').mockImplementation((name: string) => {
        if (name === '@b:example.com') return Promise.reject(new AxeError('not found', 404));
        return Promise.resolve({} as never);
      });
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      c.startBulk('ban');
      await c.runBulk();
      await settle(fixture);

      // All three attempted — the failure must not abort the batch.
      expect(spy).toHaveBeenCalledTimes(3);
      expect(c.bulkFailures()).toHaveLength(1);
      expect(c.bulkFailures()[0]).toMatchObject({ name: '@b:example.com', message: 'not found' });
      // Dialog stays open so the failure list stays readable.
      expect(c.bulkAction()).toBe('ban');
      expect(c.bulkBusy()).toBe(false);
    });

    it('stops the batch immediately on an auth failure instead of retrying every row', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      const spy = vi.spyOn(api, 'setShadowBan').mockRejectedValue(new AxeError('nope', 401));
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      c.startBulk('ban');
      await c.runBulk();
      await settle(fixture);

      expect(spy).toHaveBeenCalledTimes(1);
      expect(TestBed.inject(ConnectionService).conn()).toBeNull();
      expect(c.bulkAction()).toBeNull();
      expect(c.bulkBusy()).toBe(false);
    });

    it('tracks progress across the batch', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE));
      vi.spyOn(api, 'setShadowBan').mockResolvedValue({} as never);
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      c.startBulk('ban');
      await c.runBulk();

      expect(c.bulkDone()).toBe(3);
    });

    it('drops the selection when the page changes', async () => {
      vi.spyOn(api, 'listUsers').mockResolvedValue(page(THREE, { next_token: 3 }));
      const fixture = await create();
      const c = fixture.componentInstance;

      c.toggleSelectAll();
      await settle(fixture);
      expect(c.selectedCount()).toBe(3);

      c.nextPage();
      await settle(fixture);
      expect(c.selected().size).toBe(0);
    });
  });
});
