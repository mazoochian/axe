# Roadmap

Axe is the admin panel for [Axon](../axon), the Elixir Matrix homeserver. It
is a standalone Angular 22 SPA that talks to Axon's `/_synapse/admin/v1`
API with a bearer token — it has no backend of its own and stores nothing
server-side, so it can be served as static files from anywhere, or run
locally against a homeserver over the network.

This file starts at Phase 4 because Phases 1–3 were built before the
project had a roadmap; they are reconstructed from the commit history and
recorded here so the starting point isn't a blank page.

## Phase 1 — The panel (done)

Initial build: standalone components, signal-based state, `resource()` for
every read, Tailwind 4 design tokens with light/dark variables, SSR-safe
(no `window`/`document` at module scope). Connect screen (base URL + admin
token, validated by a real probe request before the connection is
accepted), shell with sidebar navigation, and one page per admin
capability — dashboard, users, rooms, event reports, media quarantine,
server notices.

## Phase 2 — Test harness (done)

Vitest via `@angular/build:unit-test`. Specs for every core service, every
shared component, and every feature page. This is what later caught the
`resource().value()` throw described in Phase 5.

## Phase 3 — Settings, profiles, a11y (done)

Appearance preference (light / dark / follow the OS) and saved homeserver
profiles, so switching between a staging and a production homeserver
doesn't mean re-pasting an access token. Then an accessibility pass over
the dialogs: `role="dialog"`, `aria-modal`, Escape to close, focus moved
into the dialog on open, labels associated with their controls. Cancel and
backdrop-dismiss are disabled while a request is in flight, since hiding a
dialog mid-request reads as "I cancelled that" when nothing was cancelled.

## Phase 4 — Demo mode (done)

Axe could previously only be looked at with a running, seeded homeserver
and an admin token in hand. That made it impossible to evaluate, hard to
screenshot, and awkward to develop against while Axon itself was being
changed underneath it.

`src/app/core/demo/` is a complete in-memory implementation of Axon's
admin API: ~117 accounts, 38 rooms, 27 event reports and 22 media items,
generated from a fixed PRNG seed so every run produces the same data.
Reachable from the connect screen ("Explore demo data"), flagged in the
sidebar so sample data can't be mistaken for a real homeserver, and
resettable in one click.

The important design decision is **where** the fake lives. It is a
transport-level fake — it matches on method and path and returns
`{status, body}`, exactly what a `fetch` response reduces to — rather than
a set of stubbed `AxeApiService` methods. Everything downstream of the
transport is therefore the same code in both modes: URL building, query
param encoding, status handling, `AxeError` mapping, and every component's
loading/error/success branch. A stub at the service boundary would have
skipped all of that, and the demo would have stopped being evidence about
the real code path.

Behaviour is matched against `AxonWeb.AdminController` and
`AxonWeb.FallbackController` rather than guessed, including the parts that
are easy to get wrong:

- `next_token`/`next_batch` are `null` on the last page, not `0` or absent
- users order by user id, rooms by room id, reports by **descending** id
- quarantining an unknown media id is a 404, not a silent success
- a purged room keeps its row and comes back `blocked`; it is not removed
- `limit` defaults to 100 and is capped at 1000
- `name` on a room is its **canonical alias**, so a room without one is null

An artificial ~180ms jittered latency is applied. Without it every request
would resolve in the same tick and the loading states, disabled-while-busy
buttons and reload paths would all be dead code in demo mode.

Verified end to end in a real browser: entering demo mode, bulk-banning 50
accounts, sending a notice, quarantining media, and navigating by command
palette all work, and the page issues **no network requests at all** (the
only external requests on the page are the Google Fonts links that
`index.html` has always had).

## Phase 5 — Filling in the UI (done)

Everything here uses only endpoints Axon actually serves — see "Blocked on
Axon" below for what was deliberately not built.

- **Command palette** (`Ctrl`/`Cmd`+`K`): fuzzy subsequence matching over
  navigation and actions, arrow-key selection with wraparound,
  `role="combobox"` + `aria-activedescendant` so the highlight is
  announced.
- **Users**: multi-select with an indeterminate header checkbox, and bulk
  shadow-ban / lift-ban / deactivate. Requests are sent **one at a time**
  — these endpoints are rate-limited, and firing fifty deactivations in
  parallel is the fastest way to get a 429 that leaves the batch
  half-applied. A failing row is collected and reported rather than
  aborting the run, except on an auth failure, which stops immediately
  because every remaining request would fail identically.
- **Reports**: filter across room/reporter/event/reason, sort by age or by
  score (unscored reports sort last rather than being treated as 0), a
  "reported more than once" summary, a detail dialog, and cross-links that
  hand a room id to the Rooms filter or a reporter id to the notices form.
- **Media**: pastes of a whole `mxc://server/id` URI are split across both
  fields — that is the form every id is actually copied in — plus a
  session action log, since quarantine state cannot be read back from the
  API.
- **Notices**: recipient autocomplete sourced from the users endpoint
  (deactivated accounts excluded — sending to one succeeds but nobody
  reads it), message templates, a character counter, and a session log.
- **Dashboard**: account-flag breakdown, latest reports, quick actions.
  The breakdown is explicit that it covers "the first N of M accounts"
  when the sample is capped rather than presenting a partial count as a
  server-wide total.
- **Mobile**: a real navigation drawer sharing one `ng-template` with the
  desktop sidebar, replacing the horizontally-scrolling link strip.
- **CSV export** on users, rooms and reports — RFC 4180 quoting, UTF-8
  BOM so Excel doesn't mangle non-ASCII display names. Exports what is on
  screen after filtering, rather than silently re-fetching the whole
  table.

A real bug surfaced while doing this: `resource().value()` **throws** while
the resource is in an error state, and the new export buttons read `rows()`
from outside the template's loading/error/success chain. The existing spec
suite caught it. `rows()` in both Users and Rooms is now `hasValue()`-
guarded, matching the comment Reports already carried.

## Phase 6 — Dismiss a report (done)

Unblocked now that Axon serves `DELETE /event_reports/:id`. There is no
"resolved" status column — like real Synapse, the endpoint deletes the row
outright, 200 with an empty body on success, 404 `M_NOT_FOUND` on an
unknown or already-dismissed id — so `AxeApiService.deleteReport()` mirrors
`setMediaQuarantine`'s shape rather than inventing a new one.

A "Dismiss" action was added both to each report row and to the detail
dialog, behind the same destructive confirm dialog Users already uses for
deactivation. On success the list re-fetches (`reportsRes.reload()`),
matching how Users and Media pick up state after an action rather than
splicing the row out locally; on failure (e.g. a 404 from a report someone
else already dismissed) a toast reports it and the confirm dialog stays
open, same as Media's quarantine failure handling.

`demo-server.ts` grew a matching `DELETE /event_reports/:id` handler that
removes the row from the in-memory dataset and 404s on an unknown id,
keeping demo mode's behavior identical to the real endpoint.

## Blocked on Axon — not built on purpose

Synapse's admin API is much wider than Axon's, and it would be easy to
build UI for the rest of it. That UI would be dead — every control would
404. These are listed so the next person doesn't have to re-derive the gap
by reading the Elixir router:

| Wanted | Needs from Axon |
| --- | --- |
| Report detail with event content | `GET /event_reports/:id` |
| Browse or search media | a media listing endpoint (there is none) |
| Per-user media usage, delete media | `GET /users/:id/media`, `DELETE /media/:server/:id` |
| Room member list, room state view | `GET /rooms/:id/members`, `/state` |
| Create a user, reset a password | `PUT /users/:id` |
| Promote/demote an admin | `PUT /users/:id` with `admin` |
| A user's room memberships | `GET /users/:id/joined_rooms` |
| Server version / feature display | `GET /server_version` |
| Registration tokens | the whole `/registration_tokens` family |

One smaller one worth noting: media quarantine is **write-only** (nothing
can read a media item's current state back, which is why the page keeps a
session log). The report feed had the same "can only ever grow" problem
until Phase 6 added dismiss.

## Next

Nothing here is started.

1. **Deep links for table state.** Rooms takes `?q=`, and notices takes
   `?user=`, but page/filter/sort are component state — an admin can't
   bookmark or share "deactivated users, page 3".
2. **Retry the failures from a bulk run.** The failed rows are already
   collected and displayed; they just aren't re-runnable without
   re-selecting by hand.
3. **A route guard.** Deep-linking to `/users` while disconnected renders
   the connect screen with the URL left pointing at `/users`, so the
   address bar and the page disagree.
4. **E2E tests.** The demo backend makes a Playwright suite cheap — it
   needs no homeserver, no fixtures and no network, and the dataset is
   deterministic. The manual driver script used to verify Phase 4/5 is the
   obvious starting point.
5. **Revisit when Axon grows endpoints.** The table above is the work
   list; the demo server has to grow the same endpoint at the same time,
   or demo mode silently stops matching production.
