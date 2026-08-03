import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError, EventReport, ReportsPage } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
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
});
