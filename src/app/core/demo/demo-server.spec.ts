import { describe, expect, it, beforeEach } from 'vitest';
import { DEMO_SERVER_NAME } from './demo-data';
import { DemoServer } from './demo-server';

const A = '/_synapse/admin/v1';

/** The client encodes ids before putting them in a path, so the server has
 * to be exercised the same way — an un-encoded `@user:host` would hide a
 * decoding bug that only shows up in the real app. */
const enc = encodeURIComponent;

describe('DemoServer', () => {
  let server: DemoServer;

  beforeEach(() => {
    server = new DemoServer(Date.UTC(2026, 7, 3, 12, 0, 0));
  });

  it('is deterministic across instances', () => {
    const other = new DemoServer(Date.UTC(2026, 7, 3, 12, 0, 0));
    expect(server.snapshot().users).toEqual(other.snapshot().users);
    expect(server.snapshot().rooms).toEqual(other.snapshot().rooms);
  });

  it('rejects paths outside the admin API', () => {
    expect(server.handle('GET', '/_matrix/client/v3/sync', null).status).toBe(404);
    expect(server.handle('GET', `${A}/nonsense`, null).status).toBe(404);
  });

  describe('users', () => {
    it('paginates, ordered by user id, with a null next_token on the last page', () => {
      const total = server.snapshot().users.length;

      const first = server.handle('GET', `${A}/users?from=0&limit=10`, null).body as {
        users: { name: string }[];
        total: number;
        next_token: number | null;
      };
      expect(first.users).toHaveLength(10);
      expect(first.total).toBe(total);
      expect(first.next_token).toBe(10);

      const names = first.users.map((u) => u.name);
      expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);

      const last = server.handle('GET', `${A}/users?from=${total - 3}&limit=10`, null).body as {
        users: unknown[];
        next_token: number | null;
      };
      expect(last.users).toHaveLength(3);
      // Null rather than 0 or absent — components test `next_token != null`.
      expect(last.next_token).toBeNull();
    });

    it('caps limit at 1000 and defaults it to 100', () => {
      const capped = server.handle('GET', `${A}/users?limit=99999`, null).body as {
        users: unknown[];
      };
      expect(capped.users.length).toBeLessThanOrEqual(1000);

      const defaulted = server.handle('GET', `${A}/users`, null).body as { users: unknown[] };
      expect(defaulted.users.length).toBeLessThanOrEqual(100);
    });

    it('filters on guests and deactivated, and ignores any other value', () => {
      const guests = server.handle('GET', `${A}/users?guests=true&limit=1000`, null).body as {
        users: { is_guest: boolean }[];
        total: number;
      };
      expect(guests.users.length).toBeGreaterThan(0);
      expect(guests.users.every((u) => u.is_guest)).toBe(true);
      // `total` must reflect the filtered count, not the table size.
      expect(guests.total).toBe(guests.users.length);

      const deactivated = server.handle('GET', `${A}/users?deactivated=false&limit=1000`, null)
        .body as { users: { deactivated: boolean }[] };
      expect(deactivated.users.every((u) => !u.deactivated)).toBe(true);

      const unfiltered = server.handle('GET', `${A}/users?guests=maybe&limit=1000`, null).body as {
        total: number;
      };
      expect(unfiltered.total).toBe(server.snapshot().users.length);
    });

    it('404s an unknown user and returns a known one', () => {
      const known = server.snapshot().users[0].name;
      expect(server.handle('GET', `${A}/users/${enc(known)}`, null).body).toMatchObject({
        name: known,
      });

      const missing = server.handle('GET', `${A}/users/${enc('@nobody:' + DEMO_SERVER_NAME)}`, null);
      expect(missing.status).toBe(404);
      expect(missing.body).toMatchObject({ errcode: 'M_NOT_FOUND' });
    });

    it('shadow-bans and lifts the ban', () => {
      const target = server.snapshot().users.find((u) => !u.shadow_banned)!.name;

      expect(server.handle('POST', `${A}/users/${enc(target)}/shadow_ban`, null).status).toBe(200);
      expect(server.snapshot().users.find((u) => u.name === target)!.shadow_banned).toBe(true);

      expect(server.handle('DELETE', `${A}/users/${enc(target)}/shadow_ban`, null).status).toBe(200);
      expect(server.snapshot().users.find((u) => u.name === target)!.shadow_banned).toBe(false);
    });

    it('404s a shadow-ban against an unknown user', () => {
      const res = server.handle('POST', `${A}/users/${enc('@ghost:x')}/shadow_ban`, null);
      expect(res.status).toBe(404);
    });

    it('deactivates a user', () => {
      const target = server.snapshot().users.find((u) => !u.deactivated)!.name;
      const res = server.handle('POST', `${A}/deactivate/${enc(target)}`, null);
      expect(res.body).toEqual({ id_server_unbind_result: 'success' });
      expect(server.snapshot().users.find((u) => u.name === target)!.deactivated).toBe(true);
    });
  });

  describe('rooms', () => {
    it('paginates with next_batch (not next_token)', () => {
      const page = server.handle('GET', `${A}/rooms?from=0&limit=5`, null).body as {
        rooms: unknown[];
        total_rooms: number;
        next_batch: number | null;
      };
      expect(page.rooms).toHaveLength(5);
      expect(page.total_rooms).toBe(server.snapshot().rooms.length);
      expect(page.next_batch).toBe(5);
    });

    it('purging keeps the room but marks it blocked', () => {
      const room = server.snapshot().rooms.find((r) => !r.blocked)!;
      const before = server.snapshot().rooms.length;

      const res = server.handle('DELETE', `${A}/rooms/${enc(room.room_id)}`, null);
      expect(res.body).toEqual({ delete_id: room.room_id, status: 'complete' });

      // Matches the real purge: the row survives so the id stays blocked.
      expect(server.snapshot().rooms).toHaveLength(before);
      expect(server.snapshot().rooms.find((r) => r.room_id === room.room_id)!.blocked).toBe(true);
    });

    it('404s a purge of an unknown room', () => {
      expect(server.handle('DELETE', `${A}/rooms/${enc('!nope:x')}`, null).status).toBe(404);
    });
  });

  describe('media quarantine', () => {
    it('quarantines and releases a known media id', () => {
      const item = server.snapshot().media.find((m) => !m.quarantined)!;
      const path = `${A}/media/quarantine/${enc(item.server_name)}/${enc(item.media_id)}`;

      expect(server.handle('POST', path, null).status).toBe(200);
      expect(server.snapshot().media.find((m) => m.media_id === item.media_id)!.quarantined).toBe(
        true,
      );

      expect(server.handle('DELETE', path, null).status).toBe(200);
      expect(server.snapshot().media.find((m) => m.media_id === item.media_id)!.quarantined).toBe(
        false,
      );
    });

    it('404s an unknown media id rather than silently succeeding', () => {
      const res = server.handle(
        'POST',
        `${A}/media/quarantine/${DEMO_SERVER_NAME}/doesnotexist`,
        null,
      );
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ errcode: 'M_NOT_FOUND' });
    });
  });

  describe('event reports', () => {
    it('returns newest first (descending id)', () => {
      const page = server.handle('GET', `${A}/event_reports?limit=1000`, null).body as {
        event_reports: { id: number }[];
      };
      const ids = page.event_reports.map((r) => r.id);
      expect(ids).toEqual([...ids].sort((a, b) => b - a));
    });

    it('drops reports for a purged room', () => {
      const reported = server.snapshot().reports[0].room_id;
      const before = server.snapshot().reports.length;

      server.handle('DELETE', `${A}/rooms/${enc(reported)}`, null);

      const after = server.snapshot().reports;
      expect(after.length).toBeLessThan(before);
      expect(after.some((r) => r.room_id === reported)).toBe(false);
    });

    it('deletes a report outright — there is no resolved status to set', () => {
      const target = server.snapshot().reports[0].id;
      const before = server.snapshot().reports.length;

      const res = server.handle('DELETE', `${A}/event_reports/${target}`, null);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({});
      expect(server.snapshot().reports).toHaveLength(before - 1);
      expect(server.snapshot().reports.some((r) => r.id === target)).toBe(false);
    });

    it('404s deleting an unknown report id, including one already deleted', () => {
      const missing = server.handle('DELETE', `${A}/event_reports/999999`, null);
      expect(missing.status).toBe(404);
      expect(missing.body).toMatchObject({ errcode: 'M_NOT_FOUND' });

      const target = server.snapshot().reports[0].id;
      server.handle('DELETE', `${A}/event_reports/${target}`, null);
      const again = server.handle('DELETE', `${A}/event_reports/${target}`, null);
      expect(again.status).toBe(404);
    });
  });

  describe('server notices', () => {
    it('sends to a known local user', () => {
      const target = server.snapshot().users[0].name;
      const res = server.handle('POST', `${A}/send_server_notice`, {
        user_id: target,
        content: { msgtype: 'm.text', body: 'Scheduled maintenance tonight' },
      });
      expect(res.status).toBe(200);
      expect((res.body as { event_id: string }).event_id).toMatch(/^\$notice/);
      expect(server.snapshot().noticeLog.at(-1)).toMatchObject({
        user_id: target,
        body: 'Scheduled maintenance tonight',
      });
    });

    it('404s an unknown recipient', () => {
      const res = server.handle('POST', `${A}/send_server_notice`, {
        user_id: '@ghost:elsewhere.example',
        content: { msgtype: 'm.text', body: 'hi' },
      });
      expect(res.status).toBe(404);
    });

    it('400s a missing parameter', () => {
      const res = server.handle('POST', `${A}/send_server_notice`, { user_id: '@a:b' });
      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ errcode: 'M_MISSING_PARAM' });
    });
  });

  it('reset() discards mutations', () => {
    const target = server.snapshot().users.find((u) => !u.shadow_banned)!.name;
    server.handle('POST', `${A}/users/${enc(target)}/shadow_ban`, null);
    expect(server.snapshot().users.find((u) => u.name === target)!.shadow_banned).toBe(true);

    server.reset(Date.UTC(2026, 7, 3, 12, 0, 0));
    expect(server.snapshot().users.find((u) => u.name === target)!.shadow_banned).toBe(false);
  });
});
