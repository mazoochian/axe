import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthErrorHandlerService } from './auth-error-handler.service';
import { AxeError } from './axe-api.service';
import { ConnectionService } from './connection.service';
import { ToastService } from './toast.service';

describe('AuthErrorHandlerService', () => {
  let handler: AuthErrorHandlerService;
  let connection: ConnectionService;
  let toast: ToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    handler = TestBed.inject(AuthErrorHandlerService);
    connection = TestBed.inject(ConnectionService);
    toast = TestBed.inject(ToastService);
    connection.conn.set({ baseUrl: 'https://hs.example', token: 't' });
  });

  it('handles a 403 by disconnecting and toasting, returns true', () => {
    const handled = handler.handle(new AxeError('forbidden', 403, 'M_FORBIDDEN'));
    expect(handled).toBe(true);
    expect(connection.conn()).toBeNull();
    expect(toast.toasts()[0]?.message).toBe('This account is not a server admin.');
    expect(toast.toasts()[0]?.tone).toBe('error');
  });

  it('handles a 401 by disconnecting and toasting, returns true', () => {
    const handled = handler.handle(new AxeError('unauthorized', 401));
    expect(handled).toBe(true);
    expect(connection.conn()).toBeNull();
    expect(toast.toasts()[0]?.message).toBe('Access token is invalid or expired.');
  });

  it('leaves the connection intact and returns false for a non-auth AxeError', () => {
    const handled = handler.handle(new AxeError('server exploded', 500));
    expect(handled).toBe(false);
    expect(connection.conn()).not.toBeNull();
    expect(toast.toasts()).toEqual([]);
  });

  it('returns false for a non-AxeError', () => {
    const handled = handler.handle(new Error('boom'));
    expect(handled).toBe(false);
    expect(connection.conn()).not.toBeNull();
  });
});
