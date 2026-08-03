import { Injectable, computed, inject } from '@angular/core';
import { ConnectionService } from '../connection.service';
import { DEMO_SERVER_NAME, type DemoState } from './demo-data';
import { DemoServer, type DemoResponse } from './demo-server';

/**
 * The reserved base URL that puts Axe into demo mode. It is not a
 * reachable scheme, so a stale demo connection left in local storage can
 * never accidentally send an admin token at a real host — the request is
 * answered in-process or not at all.
 */
export const DEMO_BASE_URL = `demo://${DEMO_SERVER_NAME}`;
export const DEMO_TOKEN = 'demo-token-not-a-real-credential';

export function isDemoBaseUrl(baseUrl: string | undefined | null): boolean {
  return !!baseUrl && baseUrl.startsWith('demo://');
}

/**
 * Owns the lifetime of the in-memory `DemoServer` and adds the one thing a
 * pure in-process fake is missing: latency. Without it every list would
 * resolve in the same tick, so the loading spinners, disabled-while-busy
 * buttons and optimistic-reload paths would all be dead code in demo mode
 * — the opposite of what a demo is for.
 */
@Injectable({ providedIn: 'root' })
export class DemoService {
  private connection = inject(ConnectionService);
  private server: DemoServer | null = null;

  /** Public and mutable so specs can drop it to 0. */
  latencyMs = 180;

  readonly active = computed(() => isDemoBaseUrl(this.connection.conn()?.baseUrl));

  async request(method: string, path: string, rawBody?: BodyInit | null): Promise<DemoResponse> {
    let parsedBody: unknown = null;
    if (typeof rawBody === 'string' && rawBody.length > 0) {
      try {
        parsedBody = JSON.parse(rawBody);
      } catch {
        parsedBody = rawBody;
      }
    }

    const response = this.instance().handle(method, path, parsedBody);
    if (this.latencyMs > 0) {
      // Jittered so concurrent panels (the dashboard fires three at once)
      // don't all land on the same frame, which reads as fake.
      const jitter = this.latencyMs * (0.6 + Math.random() * 0.8);
      await new Promise((resolve) => setTimeout(resolve, jitter));
    }
    return response;
  }

  snapshot(): Readonly<DemoState> {
    return this.instance().snapshot();
  }

  reset(): void {
    this.instance().reset();
  }

  /** Created on first use rather than in the constructor: the service is
   * `providedIn: 'root'`, so building a few hundred fake accounts eagerly
   * would happen for every user, demo or not — including during SSR. */
  private instance(): DemoServer {
    return (this.server ??= new DemoServer());
  }
}
