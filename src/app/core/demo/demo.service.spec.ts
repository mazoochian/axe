import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../axe-api.service';
import { ConnectionService } from '../connection.service';
import { DEMO_BASE_URL, DEMO_TOKEN, DemoService, isDemoBaseUrl } from './demo.service';

describe('isDemoBaseUrl', () => {
  it('recognises the demo scheme and nothing else', () => {
    expect(isDemoBaseUrl(DEMO_BASE_URL)).toBe(true);
    expect(isDemoBaseUrl('https://matrix.example.com')).toBe(false);
    expect(isDemoBaseUrl('')).toBe(false);
    expect(isDemoBaseUrl(null)).toBe(false);
    expect(isDemoBaseUrl(undefined)).toBe(false);
  });
});

/**
 * These go through `AxeApiService` rather than `DemoServer` directly —
 * that is the point of the exercise. They prove the demo answers the same
 * public API the components call, with the same `AxeError` mapping, so a
 * green demo run is real evidence about the production code path and not
 * just about the fake.
 */
describe('AxeApiService in demo mode', () => {
  let api: AxeApiService;
  let demo: DemoService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    api = TestBed.inject(AxeApiService);
    demo = TestBed.inject(DemoService);
    demo.latencyMs = 0;
    TestBed.inject(ConnectionService).conn.set({ baseUrl: DEMO_BASE_URL, token: DEMO_TOKEN });
  });

  it('never touches the network', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await api.listUsers({ limit: 5 });
    await api.listRooms({ limit: 5 });
    await api.listReports({ limit: 5 });

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('reports the demo connection as active', () => {
    expect(demo.active()).toBe(true);
  });

  it('lists and paginates users', async () => {
    const first = await api.listUsers({ from: 0, limit: 5 });
    expect(first.users).toHaveLength(5);
    expect(first.total).toBeGreaterThan(5);
    expect(first.next_token).toBe(5);

    const second = await api.listUsers({ from: first.next_token!, limit: 5 });
    expect(second.users[0].name).not.toBe(first.users[0].name);
  });

  it('applies the guests filter through the real query-string builder', async () => {
    const guests = await api.listUsers({ limit: 1000, guests: true });
    expect(guests.users.every((u) => u.is_guest)).toBe(true);
  });

  it('round-trips a shadow ban and shows it on the next read', async () => {
    const { users } = await api.listUsers({ limit: 1000 });
    const target = users.find((u) => !u.shadow_banned)!;

    await api.setShadowBan(target.name, true);
    expect((await api.getUser(target.name)).shadow_banned).toBe(true);

    await api.setShadowBan(target.name, false);
    expect((await api.getUser(target.name)).shadow_banned).toBe(false);
  });

  it('deactivates a user', async () => {
    const { users } = await api.listUsers({ limit: 1000 });
    const target = users.find((u) => !u.deactivated)!;

    const result = await api.deactivateUser(target.name);
    expect(result.id_server_unbind_result).toBe('success');
    expect((await api.getUser(target.name)).deactivated).toBe(true);
  });

  it('purges a room and leaves it blocked', async () => {
    const { rooms } = await api.listRooms({ limit: 1000 });
    const target = rooms.find((r) => !r.blocked)!;

    const result = await api.deleteRoom(target.room_id);
    expect(result.status).toBe('complete');
    expect((await api.getRoom(target.room_id)).blocked).toBe(true);
  });

  it('surfaces a 404 as an AxeError with the right status and errcode', async () => {
    await expect(api.getUser('@nobody:axon.local')).rejects.toMatchObject({
      status: 404,
      errcode: 'M_NOT_FOUND',
    });

    const err = await api.getUser('@nobody:axon.local').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AxeError);
    // A 404 is not an auth failure, so it must not trip the handler that
    // drops the connection.
    expect((err as AxeError).isUnauthorized).toBe(false);
    expect((err as AxeError).isForbidden).toBe(false);
  });

  it('404s quarantining an unknown media id', async () => {
    await expect(api.setMediaQuarantine('axon.local', 'nope', true)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('quarantines a media id that exists in the demo catalogue', async () => {
    const item = demo.snapshot().media.find((m) => !m.quarantined)!;
    await expect(
      api.setMediaQuarantine(item.server_name, item.media_id, true),
    ).resolves.toBeDefined();
    expect(demo.snapshot().media.find((m) => m.media_id === item.media_id)!.quarantined).toBe(true);
  });

  it('sends a server notice to a real user and 404s an unknown one', async () => {
    const { users } = await api.listUsers({ limit: 1 });
    const result = await api.sendServerNotice(users[0].name, 'Maintenance at 02:00 UTC');
    expect(result.event_id).toBeTruthy();

    await expect(api.sendServerNotice('@ghost:elsewhere.example', 'hi')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('reset() restores the seeded state', async () => {
    const { users } = await api.listUsers({ limit: 1000 });
    const target = users.find((u) => !u.deactivated)!;
    await api.deactivateUser(target.name);
    expect((await api.getUser(target.name)).deactivated).toBe(true);

    demo.reset();
    expect((await api.getUser(target.name)).deactivated).toBe(false);
  });
});
