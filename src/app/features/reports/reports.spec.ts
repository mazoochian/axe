import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError, EventReport, ReportsPage } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { ToastService } from '../../core/toast.service';
import { ReportsComponent } from './reports';

function report(overrides: Partial<EventReport> = {}): EventReport {
  return {
    id: 1,
    room_id: '!abc:example.com',
    event_id: '$xyz',
    reporter_id: '@alice:example.com',
    reason: 'spam',
    score: -50,
    received_ts: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function page(event_reports: EventReport[], opts: Partial<ReportsPage> = {}): ReportsPage {
  return { event_reports, total: event_reports.length, next_token: null, ...opts };
}

describe('ReportsComponent', () => {
  let api: AxeApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    api = TestBed.inject(AxeApiService);
    TestBed.inject(ConnectionService).conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(ReportsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('renders reports newest first', async () => {
    vi.spyOn(api, 'listReports').mockResolvedValue(
      page([
        report({ id: 1, received_ts: '2026-01-01T00:00:00.000Z', reporter_id: '@old:example.com' }),
        report({ id: 2, received_ts: '2026-06-01T00:00:00.000Z', reporter_id: '@new:example.com' }),
      ]),
    );
    const fixture = await create();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('@old:example.com');
    expect(text).toContain('@new:example.com');
    expect(text.indexOf('@new:example.com')).toBeLessThan(text.indexOf('@old:example.com'));
  });

  it('shows an empty state', async () => {
    vi.spyOn(api, 'listReports').mockResolvedValue(page([]));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('No reports.');
  });

  it('does not crash and shows the inline error on a list failure', async () => {
    vi.spyOn(api, 'listReports').mockRejectedValue(new AxeError('db down', 500));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('db down');
  });

  it('drops the connection on an auth failure', async () => {
    vi.spyOn(api, 'listReports').mockRejectedValue(new AxeError('nope', 401));
    await create();
    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });

  it('shows "no reason given" when reason is null', async () => {
    vi.spyOn(api, 'listReports').mockResolvedValue(page([report({ reason: null })]));
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('no reason given');
  });

  it('paginates using next_token', async () => {
    const spy = vi
      .spyOn(api, 'listReports')
      .mockResolvedValueOnce(page([report()], { next_token: 50 }))
      .mockResolvedValueOnce(page([report({ id: 2 })]));
    const fixture = await create();

    const next = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Next',
    )!;
    next.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(spy).toHaveBeenLastCalledWith({ from: 50, limit: 50 });
  });

  describe('dismissing a report', () => {
    async function settle(fixture: Awaited<ReturnType<typeof create>>) {
      fixture.detectChanges();
      await fixture.whenStable();
      // dismissReport() is a plain async component method, not tracked by
      // Angular's PendingTasks the way the resource() loader is — a
      // macrotask flush guarantees its .then()/.catch() has actually run
      // before DOM/service state is inspected (see the equivalent helper
      // in users.spec.ts).
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      await fixture.whenStable();
    }

    it('dismisses a report from the row action through the confirm dialog', async () => {
      vi.spyOn(api, 'listReports')
        .mockResolvedValueOnce(page([report()]))
        // The row is removed by re-fetching (matching Users/Media's
        // reload-on-success pattern), not by splicing the local array.
        .mockResolvedValueOnce(page([]));
      const deleteSpy = vi.spyOn(api, 'deleteReport').mockResolvedValue({});
      const fixture = await create();

      const dismissBtn = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b) => b.textContent?.trim() === 'Dismiss')!;
      dismissBtn.click();
      await settle(fixture);

      const confirmBtn = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
      ).find((b) => b.textContent?.trim() === 'Dismiss')!;
      confirmBtn.click();
      await settle(fixture);

      expect(deleteSpy).toHaveBeenCalledWith(1);
      // Removed from the list by re-fetching, matching Users/Media.
      expect(fixture.nativeElement.textContent).toContain('No reports.');
    });

    it('dismisses a report from the detail dialog and closes it', async () => {
      vi.spyOn(api, 'listReports').mockResolvedValue(page([report()]));
      vi.spyOn(api, 'deleteReport').mockResolvedValue({});
      const fixture = await create();

      const detailBtn = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('button'),
      ).find((b) => b.textContent?.includes('Detail'))!;
      detailBtn.click();
      await settle(fixture);
      expect(fixture.nativeElement.querySelector('app-detail-dialog')).toBeTruthy();

      const dismissInDialog = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-detail-dialog button'),
      ).find((b) => b.textContent?.includes('Dismiss report'))!;
      dismissInDialog.click();
      await settle(fixture);

      const confirmBtn = Array.from<HTMLButtonElement>(
        fixture.nativeElement.querySelectorAll('app-confirm-dialog button'),
      ).find((b) => b.textContent?.trim() === 'Dismiss')!;
      confirmBtn.click();
      await settle(fixture);

      expect(fixture.nativeElement.querySelector('app-detail-dialog')).toBeFalsy();
    });

    it('toasts an error and keeps the confirm dialog open on a failed dismiss', async () => {
      vi.spyOn(api, 'listReports').mockResolvedValue(page([report()]));
      vi.spyOn(api, 'deleteReport').mockRejectedValue(new AxeError('Not found', 404, 'M_NOT_FOUND'));
      const fixture = await create();
      const c = fixture.componentInstance;

      c.confirmDismiss.set(report());
      await c.dismissReport();
      await settle(fixture);

      expect(TestBed.inject(ToastService).toasts()[0]?.message).toBe('Not found');
      // Dialog stays open on failure — same convention as the media page's
      // quarantine confirm dialog.
      expect(c.confirmDismiss()).not.toBeNull();
    });
  });
});
