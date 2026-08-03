import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { ConnectionService } from '../../core/connection.service';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

@Component({
  selector: 'app-dashboard',
  imports: [DatePipe, RouterLink, IconComponent, PageHeaderComponent],
  templateUrl: './dashboard.html',
})
export class DashboardComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);
  private connection = inject(ConnectionService);

  /**
   * The counts come from `total` on a `limit: 1` page rather than by
   * fetching every row — the server already computes the aggregate, and
   * paging a large homeserver's whole user table just to call `.length`
   * would be a slow way to learn something the response header already
   * says.
   */
  usersRes = resource({
    params: () => ({ v: this.connection.dataVersion() }),
    loader: () => this.api.listUsers({ limit: 1 }),
  });
  roomsRes = resource({
    params: () => ({ v: this.connection.dataVersion() }),
    loader: () => this.api.listRooms({ limit: 1 }),
  });
  reportsRes = resource({
    params: () => ({ v: this.connection.dataVersion() }),
    loader: () => this.api.listReports({ limit: 1 }),
  });

  /**
   * The breakdown below needs per-account flags, which no aggregate
   * endpoint provides — so this one deliberately pulls a page of rows.
   * Capped at the API's own 1000-row ceiling, and the template says the
   * figures are "of the first N accounts" rather than presenting a
   * partial count as a server-wide total.
   */
  private readonly sampleLimit = 1000;
  sampleRes = resource({
    params: () => ({ v: this.connection.dataVersion() }),
    loader: () => this.api.listUsers({ limit: this.sampleLimit }),
  });

  recentRes = resource({
    params: () => ({ v: this.connection.dataVersion() }),
    loader: () => this.api.listReports({ limit: 5 }),
  });

  breakdown = computed(() => {
    if (!this.sampleRes.hasValue()) return null;
    const { users, total } = this.sampleRes.value();
    return {
      sampled: users.length,
      total,
      partial: users.length < total,
      admins: users.filter((u) => u.admin).length,
      guests: users.filter((u) => u.is_guest).length,
      deactivated: users.filter((u) => u.deactivated).length,
      shadowBanned: users.filter((u) => u.shadow_banned).length,
    };
  });

  recentReports = computed(() =>
    this.recentRes.hasValue() ? this.recentRes.value().event_reports.slice(0, 5) : [],
  );

  anyError = computed(
    () => !!this.usersRes.error() || !!this.roomsRes.error() || !!this.reportsRes.error(),
  );

  constructor() {
    // If any panel fails on an auth error, drop the connection.
    effect(() => {
      for (const e of [
        this.usersRes.error(),
        this.roomsRes.error(),
        this.reportsRes.error(),
        this.sampleRes.error(),
        this.recentRes.error(),
      ]) {
        if (e) this.authError.handle(e);
      }
    });
  }
}
