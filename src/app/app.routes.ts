import { Routes } from '@angular/router';
import { ShellComponent } from './layout/shell';

export const routes: Routes = [
  {
    path: '',
    component: ShellComponent,
    children: [
      {
        path: '',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.DashboardComponent),
        title: 'Axe — Axon homeserver admin panel',
      },
      {
        path: 'users',
        loadComponent: () => import('./features/users/users').then((m) => m.UsersComponent),
        title: 'Users — Axe admin',
      },
      {
        path: 'rooms',
        loadComponent: () => import('./features/rooms/rooms').then((m) => m.RoomsComponent),
        title: 'Rooms — Axe admin',
      },
      {
        path: 'reports',
        loadComponent: () => import('./features/reports/reports').then((m) => m.ReportsComponent),
        title: 'Event reports — Axe admin',
      },
      {
        path: 'media',
        loadComponent: () => import('./features/media/media').then((m) => m.MediaComponent),
        title: 'Media quarantine — Axe admin',
      },
      {
        path: 'notices',
        loadComponent: () => import('./features/notices/notices').then((m) => m.NoticesComponent),
        title: 'Server notices — Axe admin',
      },
      {
        path: 'settings',
        loadComponent: () => import('./features/settings/settings').then((m) => m.SettingsComponent),
        title: 'Settings — Axe admin',
      },
      {
        path: '**',
        loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFoundComponent),
        title: 'Page not found — Axe admin',
      },
    ],
  },
];
