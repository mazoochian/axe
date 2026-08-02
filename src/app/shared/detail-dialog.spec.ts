import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { DetailDialogComponent } from './detail-dialog';

@Component({
  selector: 'test-host',
  imports: [DetailDialogComponent],
  template: `
    @if (open()) {
      <app-detail-dialog [title]="title()" (close)="onClose()">
        <p>Body content</p>
      </app-detail-dialog>
    }
  `,
})
class HostComponent {
  open = signal(true);
  title = signal('@alice:example.com');
  onClose = vi.fn();
}

async function create() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('DetailDialogComponent', () => {
  it('renders the title and projected content', async () => {
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('@alice:example.com');
    expect(el.textContent).toContain('Body content');
  });

  it('has dialog semantics: role, aria-modal, and a label pointing at the title', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(overlay).toBeTruthy();
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    const labelledBy = overlay.getAttribute('aria-labelledby');
    const title = fixture.nativeElement.querySelector('h2');
    expect(title.id).toBe(labelledBy);
  });

  it('moves focus into the overlay so Escape works immediately', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(document.activeElement).toBe(overlay);
  });

  it('emits close when Escape is pressed', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(fixture.componentInstance.onClose).toHaveBeenCalledOnce();
  });

  it('emits close when the backdrop is clicked, but not when the panel itself is', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    const panel: HTMLElement = overlay.querySelector(':scope > div')!;

    panel.click();
    expect(fixture.componentInstance.onClose).not.toHaveBeenCalled();

    overlay.click();
    expect(fixture.componentInstance.onClose).toHaveBeenCalledOnce();
  });

  it('emits close when the Close button is clicked', async () => {
    const fixture = await create();
    const closeBtn = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Close',
    )!;
    closeBtn.click();
    expect(fixture.componentInstance.onClose).toHaveBeenCalledOnce();
  });
});
