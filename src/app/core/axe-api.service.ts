import { Injectable, inject } from '@angular/core';
import { ConnectionService, type AxeConnection } from './connection.service';
import { DemoService, isDemoBaseUrl } from './demo/demo.service';

export class AxeError extends Error {
  constructor(
    message: string,
    public status: number,
    public errcode?: string,
  ) {
    super(message);
    this.name = 'AxeError';
  }
  get isForbidden() {
    return this.status === 403;
  }
  get isUnauthorized() {
    return this.status === 401;
  }
}

export function normalizeBaseUrl(url: string) {
  return url.trim().replace(/\/+$/, '');
}

export interface AdminUser {
  name: string;
  is_guest: boolean;
  admin: boolean;
  deactivated: boolean;
  shadow_banned: boolean;
}

export interface UsersPage {
  users: AdminUser[];
  total: number;
  next_token: number | null;
}

export interface AdminRoom {
  room_id: string;
  name: string | null;
  creator: string;
  version: string;
  is_public: boolean;
  blocked: boolean;
}

export interface RoomsPage {
  rooms: AdminRoom[];
  total_rooms: number;
  next_batch: number | null;
}

export interface EventReport {
  id: number;
  room_id: string;
  event_id: string;
  reporter_id: string;
  reason: string | null;
  score: number | null;
  received_ts: string;
}

export interface ReportsPage {
  event_reports: EventReport[];
  total: number;
  next_token: number | null;
}

const A = '/_synapse/admin/v1';

@Injectable({ providedIn: 'root' })
export class AxeApiService {
  private connection = inject(ConnectionService);
  private demo = inject(DemoService);

  /**
   * Performs the request and reduces it to the two things the error
   * mapping below actually needs — a status and a parsed body.
   *
   * Demo mode branches here, at the transport, rather than by stubbing the
   * public methods: everything downstream of this point (status handling,
   * errcode extraction, the `AxeError` shapes each component reacts to) is
   * then the same code in both modes, so the demo genuinely exercises it.
   */
  private async transport(
    conn: AxeConnection,
    path: string,
    init: RequestInit,
  ): Promise<{ status: number; ok: boolean; body: unknown }> {
    if (isDemoBaseUrl(conn.baseUrl)) {
      const { status, body } = await this.demo.request(init.method ?? 'GET', path, init.body);
      return { status, ok: status >= 200 && status < 300, body };
    }

    const res = await fetch(`${normalizeBaseUrl(conn.baseUrl)}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${conn.token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });

    let body: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    return { status: res.status, ok: res.ok, body };
  }

  private async apiFetch<T>(
    path: string,
    init: RequestInit = {},
    connOverride?: AxeConnection | null,
  ): Promise<T> {
    const conn = connOverride ?? this.connection.conn();
    if (!conn) throw new AxeError('Not connected to a homeserver', 0);

    const res = await this.transport(conn, path, init);
    const body = res.body;

    if (!res.ok) {
      const errcode =
        body && typeof body === 'object' && 'errcode' in body
          ? String((body as Record<string, unknown>)['errcode'])
          : undefined;
      const errmsg =
        body && typeof body === 'object' && 'error' in body
          ? String((body as Record<string, unknown>)['error'])
          : `Request failed (${res.status})`;
      if (res.status === 403 && errcode === 'M_FORBIDDEN') {
        throw new AxeError('This account is not a server admin.', 403, errcode);
      }
      if (res.status === 401) {
        throw new AxeError('Access token is invalid or expired.', 401, errcode);
      }
      throw new AxeError(errmsg, res.status, errcode);
    }

    return body as T;
  }

  listUsers(
    params: { from?: number; limit?: number; guests?: boolean; deactivated?: boolean },
    conn?: AxeConnection | null,
  ) {
    const q = new URLSearchParams();
    q.set('from', String(params.from ?? 0));
    q.set('limit', String(params.limit ?? 50));
    if (params.guests !== undefined) q.set('guests', String(params.guests));
    if (params.deactivated !== undefined) q.set('deactivated', String(params.deactivated));
    return this.apiFetch<UsersPage>(`${A}/users?${q.toString()}`, {}, conn);
  }

  getUser(userId: string) {
    return this.apiFetch<AdminUser>(`${A}/users/${encodeURIComponent(userId)}`);
  }

  deactivateUser(userId: string) {
    return this.apiFetch<{ id_server_unbind_result: string }>(
      `${A}/deactivate/${encodeURIComponent(userId)}`,
      { method: 'POST', body: '{}' },
    );
  }

  setShadowBan(userId: string, banned: boolean) {
    return this.apiFetch<Record<string, never>>(
      `${A}/users/${encodeURIComponent(userId)}/shadow_ban`,
      { method: banned ? 'POST' : 'DELETE', ...(banned ? { body: '{}' } : {}) },
    );
  }

  listRooms(params: { from?: number; limit?: number }) {
    const q = new URLSearchParams();
    q.set('from', String(params.from ?? 0));
    q.set('limit', String(params.limit ?? 50));
    return this.apiFetch<RoomsPage>(`${A}/rooms?${q.toString()}`);
  }

  getRoom(roomId: string) {
    return this.apiFetch<AdminRoom>(`${A}/rooms/${encodeURIComponent(roomId)}`);
  }

  deleteRoom(roomId: string) {
    return this.apiFetch<{ delete_id: string; status: string }>(
      `${A}/rooms/${encodeURIComponent(roomId)}`,
      { method: 'DELETE' },
    );
  }

  setMediaQuarantine(serverName: string, mediaId: string, quarantined: boolean) {
    return this.apiFetch<Record<string, never>>(
      `${A}/media/quarantine/${encodeURIComponent(serverName)}/${encodeURIComponent(mediaId)}`,
      { method: quarantined ? 'POST' : 'DELETE', ...(quarantined ? { body: '{}' } : {}) },
    );
  }

  listReports(params: { from?: number; limit?: number }) {
    const q = new URLSearchParams();
    q.set('from', String(params.from ?? 0));
    q.set('limit', String(params.limit ?? 50));
    return this.apiFetch<ReportsPage>(`${A}/event_reports?${q.toString()}`);
  }

  deleteReport(reportId: string | number) {
    return this.apiFetch<Record<string, never>>(
      `${A}/event_reports/${encodeURIComponent(String(reportId))}`,
      { method: 'DELETE' },
    );
  }

  sendServerNotice(userId: string, body: string) {
    return this.apiFetch<{ event_id: string }>(`${A}/send_server_notice`, {
      method: 'POST',
      body: JSON.stringify({
        user_id: userId,
        content: { msgtype: 'm.text', body },
      }),
    });
  }
}
