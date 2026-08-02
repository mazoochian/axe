import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxeApiService, AxeError } from '../../core/axe-api.service';
import { ConnectionService } from '../../core/connection.service';
import { DashboardComponent } from './dashboard';

describe('DashboardComponent', () => {
  let api: AxeApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    api = TestBed.inject(AxeApiService);
    TestBed.inject(ConnectionService).conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  async function create() {
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('renders the totals from each admin endpoint', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 42, next_token: null });
    vi.spyOn(api, 'listRooms').mockResolvedValue({ rooms: [], total_rooms: 7, next_batch: null });
    vi.spyOn(api, 'listReports').mockResolvedValue({ event_reports: [], total: 3, next_token: null });

    const fixture = await create();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('42');
    expect(text).toContain('7');
    expect(text).toContain('3');
  });

  it('shows a dash and a banner when one endpoint errors', async () => {
    vi.spyOn(api, 'listUsers').mockResolvedValue({ users: [], total: 42, next_token: null });
    vi.spyOn(api, 'listRooms').mockRejectedValue(new Error('boom'));
    vi.spyOn(api, 'listReports').mockResolvedValue({ event_reports: [], total: 3, next_token: null });

    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain(
      'One or more admin endpoints failed to respond',
    );
  });

  it('drops the connection when any endpoint reports an auth failure', async () => {
    vi.spyOn(api, 'listUsers').mockRejectedValue(new AxeError('nope', 401));
    vi.spyOn(api, 'listRooms').mockResolvedValue({ rooms: [], total_rooms: 0, next_batch: null });
    vi.spyOn(api, 'listReports').mockResolvedValue({ event_reports: [], total: 0, next_token: null });

    await create();
    expect(TestBed.inject(ConnectionService).conn()).toBeNull();
  });

  it('requests each endpoint with a limit of 1', async () => {
    const usersSpy = vi
      .spyOn(api, 'listUsers')
      .mockResolvedValue({ users: [], total: 0, next_token: null });
    const roomsSpy = vi
      .spyOn(api, 'listRooms')
      .mockResolvedValue({ rooms: [], total_rooms: 0, next_batch: null });
    const reportsSpy = vi
      .spyOn(api, 'listReports')
      .mockResolvedValue({ event_reports: [], total: 0, next_token: null });

    await create();

    expect(usersSpy).toHaveBeenCalledWith({ limit: 1 });
    expect(roomsSpy).toHaveBeenCalledWith({ limit: 1 });
    expect(reportsSpy).toHaveBeenCalledWith({ limit: 1 });
  });
});
