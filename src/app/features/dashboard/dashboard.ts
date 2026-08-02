import { Component, computed, effect, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AxeApiService } from '../../core/axe-api.service';
import { AuthErrorHandlerService } from '../../core/auth-error-handler.service';
import { IconComponent } from '../../shared/icon';
import { PageHeaderComponent } from '../../shared/page-header';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, IconComponent, PageHeaderComponent],
  templateUrl: './dashboard.html',
})
export class DashboardComponent {
  private api = inject(AxeApiService);
  private authError = inject(AuthErrorHandlerService);

  usersRes = resource({ loader: () => this.api.listUsers({ limit: 1 }) });
  roomsRes = resource({ loader: () => this.api.listRooms({ limit: 1 }) });
  reportsRes = resource({ loader: () => this.api.listReports({ limit: 1 }) });

  anyError = computed(
    () => !!this.usersRes.error() || !!this.roomsRes.error() || !!this.reportsRes.error(),
  );

  constructor() {
    // If any of the three counts fail on an auth error, drop the connection.
    effect(() => {
      for (const e of [this.usersRes.error(), this.roomsRes.error(), this.reportsRes.error()]) {
        if (e) this.authError.handle(e);
      }
    });
  }
}
