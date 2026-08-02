import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConnectionService } from './connection.service';

const STORAGE_KEY = 'axe.connection';
const PROFILES_KEY = 'axe.profiles';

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

  describe('homeserver profiles', () => {
    it('starts with no saved profiles', async () => {
      const service = createServiceWithRender();
      await new Promise((r) => setTimeout(r, 0));
      expect(service.profiles()).toEqual([]);
    });

    it('loads persisted profiles on init', async () => {
      window.localStorage.setItem(
        PROFILES_KEY,
        JSON.stringify([{ id: '1', label: 'Prod', baseUrl: 'https://hs.example', token: 't' }]),
      );
      const service = createServiceWithRender();
      await new Promise((r) => setTimeout(r, 0));
      expect(service.profiles()).toEqual([
        { id: '1', label: 'Prod', baseUrl: 'https://hs.example', token: 't' },
      ]);
    });

    it('ignores malformed persisted profile data', async () => {
      window.localStorage.setItem(PROFILES_KEY, '{not json');
      const service = createServiceWithRender();
      await new Promise((r) => setTimeout(r, 0));
      expect(service.profiles()).toEqual([]);
    });

    it('drops entries missing required fields but keeps well-formed ones', async () => {
      window.localStorage.setItem(
        PROFILES_KEY,
        JSON.stringify([
          { id: '1', label: 'Prod', baseUrl: 'https://hs.example', token: 't' },
          { id: '2', label: 'Broken' },
        ]),
      );
      const service = createServiceWithRender();
      await new Promise((r) => setTimeout(r, 0));
      expect(service.profiles()).toEqual([
        { id: '1', label: 'Prod', baseUrl: 'https://hs.example', token: 't' },
      ]);
    });

    it('saveProfile() adds a new profile and persists it', () => {
      const service = createServiceWithRender();
      const saved = service.saveProfile('Prod', { baseUrl: 'https://hs.example', token: 't' });
      expect(saved.label).toBe('Prod');
      expect(service.profiles()).toEqual([saved]);
      expect(JSON.parse(window.localStorage.getItem(PROFILES_KEY)!)).toEqual([saved]);
    });

    it('saveProfile() falls back to the host as the label when none is given', () => {
      const service = createServiceWithRender();
      const saved = service.saveProfile('', { baseUrl: 'https://hs.example', token: 't' });
      expect(saved.label).toBe('hs.example');
    });

    it('saveProfile() with the same baseUrl+token renames the existing entry instead of duplicating', () => {
      const service = createServiceWithRender();
      const first = service.saveProfile('Prod', { baseUrl: 'https://hs.example', token: 't' });
      const renamed = service.saveProfile('Production', { baseUrl: 'https://hs.example', token: 't' });
      expect(renamed.id).toBe(first.id);
      expect(service.profiles()).toEqual([renamed]);
    });

    it('removeProfile() deletes a saved profile', () => {
      const service = createServiceWithRender();
      const saved = service.saveProfile('Prod', { baseUrl: 'https://hs.example', token: 't' });
      service.removeProfile(saved.id);
      expect(service.profiles()).toEqual([]);
      expect(JSON.parse(window.localStorage.getItem(PROFILES_KEY)!)).toEqual([]);
    });

    it('connectToProfile() switches the active connection to that profile', () => {
      const service = createServiceWithRender();
      const saved = service.saveProfile('Prod', { baseUrl: 'https://hs.example', token: 't' });
      service.connectToProfile(saved.id);
      expect(service.conn()).toEqual({ baseUrl: 'https://hs.example', token: 't' });
    });

    it('connectToProfile() is a no-op for an unknown id', () => {
      const service = createServiceWithRender();
      service.connectToProfile('does-not-exist');
      expect(service.conn()).toBeNull();
    });
  });
});
