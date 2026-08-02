import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConnectionService } from './connection.service';

const STORAGE_KEY = 'axe.connection';

@Component({ selector: 'test-host', template: '' })
class HostComponent {}

/** Creating (and rendering) a component is what actually flushes afterNextRender callbacks. */
function createServiceWithRender(): ConnectionService {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  return TestBed.inject(ConnectionService);
}

describe('ConnectionService', () => {
  beforeEach(() => {
    window.localStorage.clear();
    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('becomes ready with no connection when storage is empty', async () => {
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.ready()).toBe(true);
    expect(service.conn()).toBeNull();
  });

  it('loads a persisted connection from storage on init', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ baseUrl: 'https://matrix.example.com', token: 'abc' }),
    );
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.conn()).toEqual({ baseUrl: 'https://matrix.example.com', token: 'abc' });
  });

  it('ignores malformed persisted data', async () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json');
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.conn()).toBeNull();
  });

  it('ignores persisted data missing required fields', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ baseUrl: '' }));
    const service = createServiceWithRender();
    await new Promise((r) => setTimeout(r, 0));
    expect(service.conn()).toBeNull();
  });

  it('connect() persists to storage and updates the signal', () => {
    const service = createServiceWithRender();
    service.connect({ baseUrl: 'https://hs.example', token: 't' });
    expect(service.conn()).toEqual({ baseUrl: 'https://hs.example', token: 't' });
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual({
      baseUrl: 'https://hs.example',
      token: 't',
    });
  });

  it('disconnect() clears storage and the signal', () => {
    const service = createServiceWithRender();
    service.connect({ baseUrl: 'https://hs.example', token: 't' });
    service.disconnect();
    expect(service.conn()).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
