import { DEMO_SERVER_NAME, type DemoState, seedDemoState } from './demo-data';

/**
 * An in-memory stand-in for Axon's `/_synapse/admin/v1` API.
 *
 * This is deliberately a *transport-level* fake — it matches on method and
 * path and returns `{status, body}`, the same two things a real `fetch`
 * response yields — rather than a set of stubbed `AxeApiService` methods.
 * That means demo mode exercises the identical code path as production:
 * the same URL building, the same query-param encoding, the same error
 * mapping in `apiFetch`, the same `resource()` loading and error states in
 * every component. A stub at the service boundary would have quietly
 * skipped all of it, and the demo would stop being evidence that the real
 * thing works.
 *
 * Behaviour is matched against `AxonWeb.AdminController` and
 * `AxonWeb.FallbackController`, including the parts that are easy to get
 * wrong by guessing:
 *   - `next_token`/`next_batch` are null (not 0, not absent) on the last page
 *   - users are ordered by user id, rooms by room id, reports by *descending* id
 *   - quarantining an unknown media id is a 404, not a silent success
 *   - a purged room keeps its row and comes back `blocked`, it is not removed
 *   - `limit` is capped at 1000 and defaults to 100
 *   - deleting an event report has no "resolved" status to fall back to —
 *     like real Synapse, it removes the row outright, and an unknown or
 *     already-deleted id is a 404
 */

export interface DemoResponse {
  status: number;
  body: unknown;
}

const ADMIN_PREFIX = '/_synapse/admin/v1';
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

function ok(body: unknown = {}): DemoResponse {
  return { status: 200, body };
}

function notFound(): DemoResponse {
  return { status: 404, body: { errcode: 'M_NOT_FOUND', error: 'Not found' } };
}

function missingParam(error: string): DemoResponse {
  return { status: 400, body: { errcode: 'M_MISSING_PARAM', error } };
}

function unrecognized(): DemoResponse {
  return {
    status: 404,
    body: { errcode: 'M_UNRECOGNIZED', error: 'Unrecognized request' },
  };
}

/** Mirrors the controller's `paging/1`. */
function paging(params: URLSearchParams): { from: number; limit: number } {
  const from = Number.parseInt(params.get('from') ?? '0', 10) || 0;
  const requested = Number.parseInt(params.get('limit') ?? `${DEFAULT_LIMIT}`, 10) || DEFAULT_LIMIT;
  return { from, limit: Math.min(requested, MAX_LIMIT) };
}

/** The controller computes `next_token` as nil once the page runs out. */
function nextToken(from: number, pageLength: number, total: number): number | null {
  return from + pageLength < total ? from + pageLength : null;
}

/** `params["guests"]` is matched against the literal strings "true"/"false";
 * anything else (including absent) leaves the query unfiltered. */
function triFilter(raw: string | null): boolean | null {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return null;
}

export class DemoServer {
  private state: DemoState;
  private nextReportId: number;

  constructor(now?: number) {
    this.state = seedDemoState(now);
    this.nextReportId = this.state.reports.length + 1;
  }

  /** Throw the mutations away and re-seed. Backs the "Reset demo data"
   * action, so an admin can undo a destructive click without reloading. */
  reset(now?: number): void {
    this.state = seedDemoState(now);
    this.nextReportId = this.state.reports.length + 1;
  }

  /** Read-only view, for UI that needs to show what's in the demo server
   * (e.g. sample media ids — the real API has no media listing endpoint,
   * so there is nothing to discover them with). */
  snapshot(): Readonly<DemoState> {
    return this.state;
  }

  handle(method: string, url: string, body: unknown): DemoResponse {
    // `url` arrives as a path + query string; URL needs an origin to parse
    // against, and the origin is then discarded.
    const parsed = new URL(url, 'http://demo.invalid');
    const params = parsed.searchParams;
    const verb = method.toUpperCase();

    if (!parsed.pathname.startsWith(ADMIN_PREFIX)) return unrecognized();
    const segments = parsed.pathname
      .slice(ADMIN_PREFIX.length)
      .split('/')
      .filter(Boolean)
      .map(decodeURIComponent);

    const [head, ...rest] = segments;

    switch (head) {
      case 'users':
        return this.usersRoute(verb, rest, params);
      case 'deactivate':
        return verb === 'POST' && rest.length === 1 ? this.deactivate(rest[0]) : unrecognized();
      case 'rooms':
        return this.roomsRoute(verb, rest, params);
      case 'media':
        return this.mediaRoute(verb, rest);
      case 'event_reports':
        if (verb === 'GET' && rest.length === 0) return this.listReports(params);
        if (verb === 'DELETE' && rest.length === 1) return this.deleteReport(rest[0]);
        return unrecognized();
      case 'send_server_notice':
        return verb === 'POST' && rest.length === 0 ? this.sendNotice(body) : unrecognized();
      default:
        return unrecognized();
    }
  }

  // --- Users ---------------------------------------------------------------

  private usersRoute(verb: string, rest: string[], params: URLSearchParams): DemoResponse {
    // Ordered longest-match-first: `/users/:id/shadow_ban` must win over
    // `/users/:id`, which would otherwise swallow it.
    if (rest.length === 2 && rest[1] === 'shadow_ban') {
      if (verb === 'POST') return this.setShadowBan(rest[0], true);
      if (verb === 'DELETE') return this.setShadowBan(rest[0], false);
      return unrecognized();
    }
    if (verb !== 'GET') return unrecognized();
    if (rest.length === 0) return this.listUsers(params);
    if (rest.length === 1) return this.getUser(rest[0]);
    return unrecognized();
  }

  private listUsers(params: URLSearchParams): DemoResponse {
    const guests = triFilter(params.get('guests'));
    const deactivated = triFilter(params.get('deactivated'));

    const filtered = this.state.users.filter(
      (u) =>
        (guests === null || u.is_guest === guests) &&
        (deactivated === null || u.deactivated === deactivated),
    );

    const { from, limit } = paging(params);
    const page = filtered.slice(from, from + limit);

    return ok({
      users: page,
      total: filtered.length,
      next_token: nextToken(from, page.length, filtered.length),
    });
  }

  private getUser(userId: string): DemoResponse {
    const user = this.state.users.find((u) => u.name === userId);
    return user ? ok(user) : notFound();
  }

  private deactivate(userId: string): DemoResponse {
    const user = this.state.users.find((u) => u.name === userId);
    if (!user) return notFound();
    user.deactivated = true;
    return ok({ id_server_unbind_result: 'success' });
  }

  private setShadowBan(userId: string, banned: boolean): DemoResponse {
    const user = this.state.users.find((u) => u.name === userId);
    if (!user) return notFound();
    user.shadow_banned = banned;
    return ok();
  }

  // --- Rooms ---------------------------------------------------------------

  private roomsRoute(verb: string, rest: string[], params: URLSearchParams): DemoResponse {
    if (verb === 'GET' && rest.length === 0) return this.listRooms(params);
    if (verb === 'GET' && rest.length === 1) return this.getRoom(rest[0]);
    if (verb === 'DELETE' && rest.length === 1) return this.purgeRoom(rest[0]);
    return unrecognized();
  }

  private listRooms(params: URLSearchParams): DemoResponse {
    const { from, limit } = paging(params);
    const total = this.state.rooms.length;
    const page = this.state.rooms.slice(from, from + limit);

    return ok({
      rooms: page,
      total_rooms: total,
      next_batch: nextToken(from, page.length, total),
    });
  }

  private getRoom(roomId: string): DemoResponse {
    const room = this.state.rooms.find((r) => r.room_id === roomId);
    return room ? ok(room) : notFound();
  }

  private purgeRoom(roomId: string): DemoResponse {
    const room = this.state.rooms.find((r) => r.room_id === roomId);
    if (!room) return notFound();
    // The real purge drops the room's events and memberships but keeps the
    // `rooms` row so the id stays blocked — the room therefore still shows
    // up in the listing afterwards, now flagged.
    room.blocked = true;
    this.state.reports = this.state.reports.filter((r) => r.room_id !== roomId);
    return ok({ delete_id: roomId, status: 'complete' });
  }

  // --- Media ---------------------------------------------------------------

  private mediaRoute(verb: string, rest: string[]): DemoResponse {
    if (rest.length !== 3 || rest[0] !== 'quarantine') return unrecognized();
    const mediaId = rest[2];
    if (verb === 'POST') return this.setQuarantine(mediaId, true);
    if (verb === 'DELETE') return this.setQuarantine(mediaId, false);
    return unrecognized();
  }

  private setQuarantine(mediaId: string, quarantined: boolean): DemoResponse {
    // The controller matches on media_id alone (the server_name segment is
    // accepted but unused) and 404s when the update touches no rows.
    const item = this.state.media.find((m) => m.media_id === mediaId);
    if (!item) return notFound();
    item.quarantined = quarantined;
    return ok();
  }

  // --- Reports -------------------------------------------------------------

  private listReports(params: URLSearchParams): DemoResponse {
    const { from, limit } = paging(params);
    const ordered = [...this.state.reports].sort((a, b) => b.id - a.id);
    const page = ordered.slice(from, from + limit);

    return ok({
      event_reports: page,
      total: ordered.length,
      next_token: nextToken(from, page.length, ordered.length),
    });
  }

  /** There is no "resolved" status column — the real endpoint, like
   * Synapse's, permanently deletes the row. A report id not currently in
   * the table (already dismissed, or never existed) is a 404, not a
   * silent success, matching quarantine's handling of an unknown media
   * id. */
  private deleteReport(reportIdRaw: string): DemoResponse {
    const reportId = Number.parseInt(reportIdRaw, 10);
    const before = this.state.reports.length;
    this.state.reports = this.state.reports.filter((r) => r.id !== reportId);
    if (this.state.reports.length === before) return notFound();
    return ok();
  }

  // --- Server notices ------------------------------------------------------

  private sendNotice(body: unknown): DemoResponse {
    const payload = (body ?? {}) as { user_id?: unknown; content?: unknown };
    if (typeof payload.user_id !== 'string' || !payload.content) {
      return missingParam('user_id and content are required');
    }
    if (!this.state.users.some((u) => u.name === payload.user_id)) return notFound();

    const content = payload.content as { body?: unknown };
    const eventId = `$notice${this.nextReportId++}${Math.random().toString(36).slice(2, 10)}`;
    this.state.noticeLog.push({
      user_id: payload.user_id,
      body: typeof content.body === 'string' ? content.body : '',
      event_id: eventId,
      ts: new Date().toISOString(),
    });
    return ok({ event_id: eventId });
  }
}

export { DEMO_SERVER_NAME };
