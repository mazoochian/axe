import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError, normalizeBaseUrl } from './axe-api.service';
import { ConnectionService } from './connection.service';

const CONN = { baseUrl: 'https://matrix.example.com', token: 'tok123' };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('normalizeBaseUrl', () => {
  it('trims whitespace', () => {
    expect(normalizeBaseUrl('  https://x.example  ')).toBe('https://x.example');
  });

  it('strips trailing slashes', () => {
    expect(normalizeBaseUrl('https://x.example///')).toBe('https://x.example');
  });

  it('leaves a clean URL untouched', () => {
    expect(normalizeBaseUrl('https://x.example')).toBe('https://x.example');
  });
});

describe('AxeApiService', () => {
  let service: AxeApiService;
  let connection: ConnectionService;
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(AxeApiService);
    connection = TestBed.inject(ConnectionService);
    connection.conn.set(CONN);
    fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws when there is no active connection and no override', async () => {
    connection.conn.set(null);
    await expect(service.listUsers({})).rejects.toThrow('Not connected to a homeserver');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('listUsers sends default paging and auth header', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ users: [], total: 0, next_token: null }));
    await service.listUsers({});
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://matrix.example.com/_synapse/admin/v1/users?from=0&limit=50');
    expect(init.headers.Authorization).toBe('Bearer tok123');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('listUsers forwards guests/deactivated filters when set', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ users: [], total: 0, next_token: null }));
    await service.listUsers({ from: 20, limit: 10, guests: false, deactivated: true });
    const [url] = fetchSpy.mock.calls[0];
    expect(url).toBe(
      'https://matrix.example.com/_synapse/admin/v1/users?from=20&limit=10&guests=false&deactivated=true',
    );
  });

  it('listUsers can use an explicit connection override instead of the stored one', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ users: [], total: 0, next_token: null }));
    connection.conn.set(null);
    await service.listUsers({ limit: 1 }, { baseUrl: 'https://other.example', token: 'zzz' });
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://other.example/_synapse/admin/v1/users?from=0&limit=1');
    expect(init.headers.Authorization).toBe('Bearer zzz');
  });

  it('getUser encodes the user id in the path', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ name: '@a:b', is_guest: false, admin: false, deactivated: false, shadow_banned: false }));
    await service.getUser('@weird user:example.com');
    const [url] = fetchSpy.mock.calls[0];
    expect(url).toBe(
      'https://matrix.example.com/_synapse/admin/v1/users/%40weird%20user%3Aexample.com',
    );
  });

  it('deactivateUser POSTs to the deactivate endpoint', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ id_server_unbind_result: 'success' }));
    const result = await service.deactivateUser('@u:example.com');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://matrix.example.com/_synapse/admin/v1/deactivate/%40u%3Aexample.com');
    expect(init.method).toBe('POST');
    expect(result.id_server_unbind_result).toBe('success');
  });

  it('setShadowBan(true) POSTs, setShadowBan(false) DELETEs', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({}));
    await service.setShadowBan('@u:example.com', true);
    expect(fetchSpy.mock.calls[0][1].method).toBe('POST');
    expect(fetchSpy.mock.calls[0][1].body).toBe('{}');

    fetchSpy.mockClear();
    fetchSpy.mockResolvedValue(jsonResponse({}));
    await service.setShadowBan('@u:example.com', false);
    expect(fetchSpy.mock.calls[0][1].method).toBe('DELETE');
    expect(fetchSpy.mock.calls[0][1].body).toBeUndefined();
  });

  it('listRooms / getRoom / deleteRoom hit the expected paths', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ rooms: [], total_rooms: 0, next_batch: null }));
    await service.listRooms({ from: 5, limit: 25 });
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://matrix.example.com/_synapse/admin/v1/rooms?from=5&limit=25',
    );

    fetchSpy.mockClear();
    fetchSpy.mockResolvedValue(
      jsonResponse({ room_id: '!r:example.com', name: null, creator: '@a:example.com', version: '10', is_public: false, blocked: false }),
    );
    await service.getRoom('!r:example.com');
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://matrix.example.com/_synapse/admin/v1/rooms/!r%3Aexample.com',
    );

    fetchSpy.mockClear();
    fetchSpy.mockResolvedValue(jsonResponse({ delete_id: '!r:example.com', status: 'complete' }));
    await service.deleteRoom('!r:example.com');
    expect(fetchSpy.mock.calls[0][1].method).toBe('DELETE');
  });

  it('setMediaQuarantine encodes server name and media id', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({}));
    await service.setMediaQuarantine('example.com', 'abc123', true);
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://matrix.example.com/_synapse/admin/v1/media/quarantine/example.com/abc123',
    );
    expect(fetchSpy.mock.calls[0][1].method).toBe('POST');
  });

  it('listReports paginates', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ event_reports: [], total: 0, next_token: null }));
    await service.listReports({ from: 0, limit: 50 });
    expect(fetchSpy.mock.calls[0][0]).toBe(
      'https://matrix.example.com/_synapse/admin/v1/event_reports?from=0&limit=50',
    );
  });

  it('deleteReport DELETEs the report by id', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({}));
    await service.deleteReport(42);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://matrix.example.com/_synapse/admin/v1/event_reports/42');
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
  });

  it('deleteReport surfaces a 404 for an already-gone report', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ errcode: 'M_NOT_FOUND', error: 'Not found' }, 404));
    await expect(service.deleteReport(42)).rejects.toMatchObject({
      message: 'Not found',
      status: 404,
      errcode: 'M_NOT_FOUND',
    });
  });

  it('sendServerNotice posts user_id and content', async () => {
    fetchSpy.mockResolvedValue(jsonResponse({ event_id: '$1' }));
    await service.sendServerNotice('@u:example.com', 'hello');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://matrix.example.com/_synapse/admin/v1/send_server_notice');
    expect(JSON.parse(init.body)).toEqual({
      user_id: '@u:example.com',
      content: { msgtype: 'm.text', body: 'hello' },
    });
  });

  describe('error handling', () => {
    it('maps a 403 M_FORBIDDEN to a friendly AxeError', async () => {
      fetchSpy.mockResolvedValue(jsonResponse({ errcode: 'M_FORBIDDEN', error: 'nope' }, 403));
      await expect(service.listUsers({})).rejects.toMatchObject({
        message: 'This account is not a server admin.',
        status: 403,
        errcode: 'M_FORBIDDEN',
      });
    });

    it('maps a 401 to a friendly AxeError', async () => {
      fetchSpy.mockResolvedValue(jsonResponse({ errcode: 'M_UNKNOWN_TOKEN' }, 401));
      await expect(service.listUsers({})).rejects.toMatchObject({
        message: 'Access token is invalid or expired.',
        status: 401,
      });
    });

    it('surfaces the server-provided error message for other failures', async () => {
      fetchSpy.mockResolvedValue(jsonResponse({ errcode: 'M_NOT_FOUND', error: 'no such room' }, 404));
      await expect(service.listRooms({})).rejects.toMatchObject({
        message: 'no such room',
        status: 404,
        errcode: 'M_NOT_FOUND',
      });
    });

    it('falls back to a generic message when the body has no error field', async () => {
      fetchSpy.mockResolvedValue(new Response('', { status: 500 }));
      await expect(service.listRooms({})).rejects.toMatchObject({
        message: 'Request failed (500)',
        status: 500,
      });
    });

    it('AxeError exposes isForbidden/isUnauthorized correctly', () => {
      expect(new AxeError('x', 403).isForbidden).toBe(true);
      expect(new AxeError('x', 403).isUnauthorized).toBe(false);
      expect(new AxeError('x', 401).isUnauthorized).toBe(true);
      expect(new AxeError('x', 500).isForbidden).toBe(false);
    });
  });
});
