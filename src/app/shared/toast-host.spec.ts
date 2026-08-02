import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ToastService } from '../core/toast.service';
import { ToastHostComponent } from './toast-host';

async function create() {
  const fixture = TestBed.createComponent(ToastHostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

describe('ToastHostComponent', () => {
  it('renders nothing when there are no toasts', async () => {
    const fixture = await create();
    expect(fixture.nativeElement.querySelectorAll('[role], .pointer-events-auto').length).toBe(0);
  });

  it('renders a toast pushed to ToastService', async () => {
    const fixture = await create();
    const toast = TestBed.inject(ToastService);
    toast.success('Saved changes');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Saved changes');
  });

  it('applies a distinct style for error toasts', async () => {
    const fixture = await create();
    const toast = TestBed.inject(ToastService);
    toast.error('Something broke');
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement.querySelector('.pointer-events-auto');
    expect(el.className).toContain('text-destructive');
  });

  it('dismiss button removes the toast', async () => {
    const fixture = await create();
    const toast = TestBed.inject(ToastService);
    toast.success('Bye soon');
    fixture.detectChanges();
    await fixture.whenStable();

    const dismissBtn: HTMLButtonElement = fixture.nativeElement.querySelector(
      'button[aria-label="Dismiss"]',
    );
    dismissBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).not.toContain('Bye soon');
  });
});
