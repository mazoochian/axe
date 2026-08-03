import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminRoom, AxeApiService, AxeError, RoomsPage } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { RoomsComponent } from './rooms';

function room(overrides: Partial<AdminRoom> = {}): AdminRoom {
  return {
    room_id: '!abc:example.com',
    name: 'General',
    creator: '@alice:example.com',
    version: '10',
    is_public: true,
    blocked: false,
    ...overrides,
  };
}

function page(rooms: AdminRoom[], opts: Partial<RoomsPage> = {}): RoomsPage {
  return { rooms, total_rooms: rooms.length, next_batch: null, ...opts };
}

describe('RoomsComponent', () => {
  let api: AxeApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    api = TestBed.inject(AxeApiService);
    TestBed.inject(ConnectionService).conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(RoomsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  async function settle(fixture: Awaited<ReturnType<typeof create>>) {
    fixture.detectChanges();
    await fixture.whenStable();
    // A component's own async method (purge(), ...) isn't tracked by
    // Angular's PendingTasks the way resource() loaders are, so
    // whenStable() can resolve before its .then()/.catch() continuation has
    // actually run. A macrotask flush guarantees any already-queued
    // microtask has drained before DOM/service state is inspected.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  }

  it('renders fetched rows', async () => {
    vi.spyOn(api, 'listRooms').mockResolvedValue(
      page([room(), room({ room_id: '!def:example.com', name: 'Random' })]),
    );
    const fixture = await create();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('!abc:example.com');
    expect(text).toContain('Random');
  });

  it('shows an empty state', async () => {
    vi.spyOn(api, 'listRooms').mockResolvedValue(page([]));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('No rooms match.');
  });

  it('does not crash and shows the inline error on a list failure', async () => {
    vi.spyOn(api, 'listRooms').mockRejectedValue(new AxeError('server on fire', 500));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('server on fire');
  });

  it('drops the connection on an auth failure', async () => {
    vi.spyOn(api, 'listRooms').mockRejectedValue(new AxeError('nope', 403, 'M_FORBIDDEN'));
    await create();
    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });

  it('filters rows client-side by room id, name, or creator', async () => {
    vi.spyOn(api, 'listRooms').mockResolvedValue(
      page([room({ name: 'General' }), room({ room_id: '!other:example.com', name: 'Random' })]),
    );
    const fixture = await create();
    const searchInput: HTMLInputElement = fixture.nativeElement.querySelector('input');
    searchInput.value = 'general';
    searchInput.dispatchEvent(new Event('input'));
    await settle(fixture);

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('General');
    expect(text).not.toContain('Random');
  });

  it('shows "unnamed" for rooms without a canonical alias', async () => {
    vi.spyOn(api, 'listRooms').mockResolvedValue(page([room({ name: null })]));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('unnamed');
  });

  it('paginates using next_batch', async () => {
    const spy = vi
      .spyOn(api, 'listRooms')
      .mockResolvedValueOnce(page([room()], { next_batch: 50 }))
      .mockResolvedValueOnce(page([room({ room_id: '!page2:example.com' })]));
    const fixture = await create();

    const next = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Next',
    )!;
    next.click();
    await settle(fixture);

    expect(spy).toHaveBeenLastCalledWith({ from: 50, limit: 50 });
  });

  it('opens the detail dialog and loads a single room', async () => {
    vi.spyOn(api, 'listRooms').mockResolvedValue(page([room()]));
    vi.spyOn(api, 'getRoom').mockResolvedValue(room({ blocked: true }));
    const fixture = await create();

    const detailBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Detail'),
    )!;
    detailBtn.click();
    await settle(fixture);

    expect(api.getRoom).toHaveBeenCalledWith('!abc:example.com');
    expect(fixture.nativeElement.textContent).toContain('!abc:example.com');
  });

  it('purges a room through the type-to-confirm dialog', async () => {
    vi.spyOn(api, 'listRooms').mockResolvedValue(page([room()]));
    const purgeSpy = vi
      .spyOn(api, 'deleteRoom')
      .mockResolvedValue({ delete_id: '!abc:example.com', status: 'complete' });
    const fixture = await create();

    const purgeBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Purge'),
    )!;
    purgeBtn.click();
    await settle(fixture);

    const confirmBtn = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
    ).find((b) => b.textContent?.trim() === 'Purge room')!;
    expect(confirmBtn.disabled).toBe(true);

    const typeInput: HTMLInputElement = fixture.nativeElement.querySelector('app-confirm-dialog input');
    typeInput.value = '!abc:example.com';
    typeInput.dispatchEvent(new Event('input'));
    await settle(fixture);

    expect(confirmBtn.disabled).toBe(false);
    confirmBtn.click();
    await settle(fixture);

    expect(purgeSpy).toHaveBeenCalledWith('!abc:example.com');
  });
});
