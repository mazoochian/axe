import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ToastService);
  });

  it('starts with no toasts', () => {
    expect(service.toasts()).toEqual([]);
  });

  it('pushes a success toast', () => {
    service.success('Saved');
    expect(service.toasts()).toEqual([{ id: 1, message: 'Saved', tone: 'success' }]);
  });

  it('pushes an error toast', () => {
    service.error('Broke');
    expect(service.toasts()).toEqual([{ id: 1, message: 'Broke', tone: 'error' }]);
  });

  it('assigns increasing ids across multiple toasts', () => {
    service.success('a');
    service.error('b');
    const ids = service.toasts().map((t) => t.id);
    expect(ids).toEqual([1, 2]);
  });

  it('dismiss removes only the matching toast', () => {
    service.success('a');
    service.error('b');
    const [first] = service.toasts();
    service.dismiss(first.id);
    expect(service.toasts().map((t) => t.message)).toEqual(['b']);
  });

  it('auto-dismisses a toast after 4 seconds', () => {
    vi.useFakeTimers();
    try {
      service.success('temp');
      expect(service.toasts().length).toBe(1);
      vi.advanceTimersByTime(4000);
      expect(service.toasts().length).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
