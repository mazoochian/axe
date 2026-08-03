/**
 * CSV export for the list pages.
 *
 * Exports only what is on screen — the current page, after the client-side
 * filter — rather than silently re-fetching the whole table. An admin who
 * filtered to 12 rows and got a 5,000-row file back would reasonably call
 * that a bug, and paging the entire table behind a button is an expensive
 * surprise on a large homeserver.
 */

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

/** RFC 4180 quoting: double the quotes, then wrap anything containing a
 * quote, comma, or newline. */
function escapeCell(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const text = String(raw);
  return /["\n\r,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv<T>(rows: readonly T[], columns: readonly CsvColumn<T>[]): string {
  const lines = [columns.map((c) => escapeCell(c.header)).join(',')];
  for (const row of rows) {
    lines.push(columns.map((c) => escapeCell(c.value(row))).join(','));
  }
  return lines.join('\r\n');
}

/**
 * Trigger a download of `content` as `filename`. No-ops outside a browser
 * so an SSR render can't reach for `document`.
 */
export function downloadCsv(filename: string, content: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;

  // The BOM is what makes Excel read the file as UTF-8; without it,
  // non-ASCII display names arrive mangled.
  const blob = new Blob([`﻿${content}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/** `axe-users-2026-08-03.csv` — dated so repeated exports don't collide. */
export function csvFilename(prefix: string, now: Date = new Date()): string {
  return `axe-${prefix}-${now.toISOString().slice(0, 10)}.csv`;
}
