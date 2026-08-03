/**
 * Seed data for Axe's demo mode.
 *
 * Generated from a fixed PRNG seed so the dataset is identical on every
 * run — screenshots, specs and bug reports all refer to the same accounts
 * and rooms. Only the timestamps are relative to when the demo is first
 * opened, so "2 hours ago" stays plausible instead of drifting into
 * history; that happens lazily in `seedDemoState`, never at module load,
 * so nothing here can differ between the server render and hydration.
 *
 * Shapes mirror `AxonWeb.AdminController`'s `select:` maps exactly. Where
 * the real controller stores more than it returns (media rows, notice
 * events) the extra fields live here too, so `demo-server.ts` can enforce
 * the same 404s the real server does rather than accepting anything.
 */

export const DEMO_SERVER_NAME = 'axon.local';

export interface DemoUser {
  name: string;
  is_guest: boolean;
  admin: boolean;
  deactivated: boolean;
  shadow_banned: boolean;
}

export interface DemoRoom {
  room_id: string;
  /** The room's canonical alias — the real controller selects
   * `r.canonical_alias` into the field it calls `name`, so a room without
   * one comes back null rather than falling back to a display name. */
  name: string | null;
  creator: string;
  version: string;
  is_public: boolean;
  blocked: boolean;
}

export interface DemoReport {
  id: number;
  room_id: string;
  event_id: string;
  reporter_id: string;
  reason: string | null;
  score: number | null;
  received_ts: string;
}

export interface DemoMedia {
  server_name: string;
  media_id: string;
  quarantined: boolean;
  upload_name: string;
  content_type: string;
  size: number;
  uploader: string;
}

export interface DemoState {
  users: DemoUser[];
  rooms: DemoRoom[];
  reports: DemoReport[];
  media: DemoMedia[];
  /** Notices sent during this session. The real API returns only an
   * event id and keeps no admin-visible log, so this is never served as
   * an endpoint — it backs the Notices page's local "sent" list. */
  noticeLog: { user_id: string; body: string; event_id: string; ts: string }[];
}

/** mulberry32 — small, fast, and stable across engines, which matters
 * more here than statistical quality: the same seed must produce the same
 * demo server in Chrome, in Node during SSR, and under Vitest. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LOCALPARTS = [
  'aisha', 'rowan', 'devi', 'mikkel', 'sora', 'imani', 'tomas', 'yuki',
  'nadia', 'ottoline', 'kwame', 'liesel', 'ravi', 'esme', 'joon', 'petra',
  'amara', 'bruno', 'freya', 'hassan', 'ingrid', 'jarek', 'kaito', 'lucia',
  'mateo', 'nour', 'oscar', 'priya', 'quinn', 'rafael', 'sanne', 'theo',
  'ulla', 'viktor', 'wren', 'xiulan', 'yosef', 'zara', 'anouk', 'basil',
  'cato', 'dilara', 'elio', 'fiona', 'gideon', 'hana', 'ilya', 'juno',
];

const ROOM_TOPICS = [
  'general', 'ops', 'incident-response', 'design-review', 'random',
  'releases', 'support', 'federation-testing', 'security', 'onboarding',
  'infra', 'docs', 'backend', 'frontend', 'announcements', 'watercooler',
  'postmortems', 'oncall', 'hiring', 'localisation', 'accessibility',
  'db-migrations', 'observability', 'bridge-dev',
];

const REPORT_REASONS = [
  'Spam links posted repeatedly across several rooms',
  'Harassment directed at another member',
  'Off-topic advertising',
  'Sharing credentials in a public room',
  'Graphic content with no content warning',
  'Impersonating a server admin',
  'Automated flood from what looks like a bot account',
  'Repeated unsolicited direct messages',
  null,
  'Doxxing — posted a home address',
  'Coordinated brigading from a federated server',
];

const MEDIA_FILES: [string, string, number][] = [
  ['incident-timeline.png', 'image/png', 284_119],
  ['q3-capacity.pdf', 'application/pdf', 1_942_688],
  ['screenshot-2026-07-14.png', 'image/png', 91_204],
  ['voice-message.ogg', 'audio/ogg', 44_310],
  ['deploy-log.txt', 'text/plain', 12_884],
  ['team-photo.jpg', 'image/jpeg', 2_310_552],
  ['schema-diagram.svg', 'image/svg+xml', 38_017],
  ['onboarding-clip.mp4', 'video/mp4', 8_411_920],
  ['banner.webp', 'image/webp', 156_442],
  ['backup-manifest.json', 'application/json', 7_733],
];

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

function randomId(rand: () => number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ID_ALPHABET[Math.floor(rand() * ID_ALPHABET.length)];
  }
  return out;
}

/**
 * Build a fresh demo dataset. `now` is injected so callers (and specs)
 * control the clock rather than the module reaching for `Date.now()`
 * itself.
 */
export function seedDemoState(now: number = Date.now()): DemoState {
  const rand = mulberry32(0x4158_45ff);

  // --- Users ------------------------------------------------------------
  // Every localpart appears once bare, then again suffixed, which gets us
  // past 50 accounts (enough for real pagination at the default page size)
  // without inventing another name list.
  const users: DemoUser[] = [];
  const localparts = [
    ...LOCALPARTS,
    ...LOCALPARTS.map((l, i) => `${l}${(i % 7) + 2}`),
    ...LOCALPARTS.slice(0, 20).map((l) => `${l}.admin`),
  ];

  for (const localpart of localparts) {
    const roll = rand();
    users.push({
      name: `@${localpart}:${DEMO_SERVER_NAME}`,
      is_guest: roll > 0.93,
      admin: localpart.endsWith('.admin') && rand() > 0.45,
      deactivated: roll > 0.86 && roll <= 0.93,
      shadow_banned: roll > 0.79 && roll <= 0.86,
    });
  }

  // The account the demo "signs you in" as. Guaranteed present and admin
  // so the Users page always has at least one unambiguous admin row.
  users.push({
    name: `@axe-demo:${DEMO_SERVER_NAME}`,
    is_guest: false,
    admin: true,
    deactivated: false,
    shadow_banned: false,
  });

  // The controller orders by user_id ascending; the demo server slices
  // this array directly, so it has to be stored that way.
  users.sort((a, b) => a.name.localeCompare(b.name));

  const activeUsers = users.filter((u) => !u.deactivated && !u.is_guest);
  const pickUser = () => activeUsers[Math.floor(rand() * activeUsers.length)].name;

  // --- Rooms ------------------------------------------------------------
  const rooms: DemoRoom[] = [];
  for (const topic of ROOM_TOPICS) {
    const isPublic = rand() > 0.35;
    rooms.push({
      room_id: `!${randomId(rand, 18)}:${DEMO_SERVER_NAME}`,
      // Private rooms mostly never get a canonical alias published.
      name: isPublic || rand() > 0.7 ? `#${topic}:${DEMO_SERVER_NAME}` : null,
      creator: pickUser(),
      version: ['10', '11', '12'][Math.floor(rand() * 3)],
      is_public: isPublic,
      blocked: rand() > 0.92,
    });
  }
  // A handful of alias-less direct-message rooms, so the Rooms table has
  // rows where the only identifier is the room id.
  for (let i = 0; i < 14; i++) {
    rooms.push({
      room_id: `!${randomId(rand, 18)}:${DEMO_SERVER_NAME}`,
      name: null,
      creator: pickUser(),
      version: ['10', '11', '12'][Math.floor(rand() * 3)],
      is_public: false,
      blocked: false,
    });
  }
  rooms.sort((a, b) => a.room_id.localeCompare(b.room_id));

  // --- Reports ----------------------------------------------------------
  const reports: DemoReport[] = [];
  const reportCount = 27;
  for (let i = 0; i < reportCount; i++) {
    const room = rooms[Math.floor(rand() * rooms.length)];
    // Spread over roughly the last three weeks, newest last so that the
    // ascending id order below lines up with ascending time — the real
    // table's ids are a serial sequence, so this keeps `order_by: desc: id`
    // and "newest first" meaning the same thing.
    const ageMs = Math.floor((reportCount - i) * 18.5 * 3_600_000 * (0.5 + rand()));
    reports.push({
      id: i + 1,
      room_id: room.room_id,
      event_id: `$${randomId(rand, 43)}`,
      reporter_id: pickUser(),
      reason: REPORT_REASONS[Math.floor(rand() * REPORT_REASONS.length)],
      score: rand() > 0.4 ? -Math.floor(rand() * 101) : null,
      received_ts: new Date(now - ageMs).toISOString(),
    });
  }

  // --- Media ------------------------------------------------------------
  const media: DemoMedia[] = [];
  for (let i = 0; i < 22; i++) {
    const [uploadName, contentType, size] = MEDIA_FILES[i % MEDIA_FILES.length];
    media.push({
      server_name: DEMO_SERVER_NAME,
      media_id: randomId(rand, 24),
      quarantined: rand() > 0.85,
      upload_name: uploadName,
      content_type: contentType,
      size,
      uploader: pickUser(),
    });
  }

  return { users, rooms, reports, media, noticeLog: [] };
}
