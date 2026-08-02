import { RenderMode, ServerRoute } from '@angular/ssr';

// All routes are rendered per-request: connection state lives in the browser's
// localStorage and every admin API call targets an operator-chosen homeserver,
// so there is nothing meaningful to prerender at build time.
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server,
  },
];
