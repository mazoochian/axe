import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialogComponent } from './confirm-dialog';

@Component({
  selector: 'test-host',
  imports: [ConfirmDialogComponent],
  template: `
    <app-confirm-dialog
      [open]="open()"
      [title]="title()"
      [confirmLabel]="confirmLabel()"
      [destructive]="destructive()"
      [typeToConfirm]="typeToConfirm()"
      [busy]="busy()"
      (openChange)="onOpenChange($event)"
      (confirmed)="onConfirmed()"
    >
      Are you sure?
    </app-confirm-dialog>
  `,
})
class HostComponent {
  // Signals (not plain fields): mutating a plain field on an already-
  // rendered zoneless component is not guaranteed to propagate into a
  // child's input on a later detectChanges() pass — Angular's zoneless
  // scheduler only re-checks a view when something in its reactive graph
  // (a signal write, an event binding, etc.) notifies it. A directly
  // assigned instance property does neither, so it can look like the
  // update silently "didn't happen" even though detectChanges()+
  // whenStable() were both awaited. Routing host test state through
  // signals sidesteps this entirely and matches how the app itself
  // drives these inputs (ConnectionService, resource(), etc. are all
  // signal-backed).
  open = signal(true);
  title = signal('Delete user');
  confirmLabel = signal('Delete');
  destructive = signal(true);
  typeToConfirm = signal<string | undefined>(undefined);
  busy = signal(false);

  onOpenChange = vi.fn();
  onConfirmed = vi.fn();
}

async function create(overrides: Partial<{
  open: boolean;
  title: string;
  confirmLabel: string;
  destructive: boolean;
  typeToConfirm: string | undefined;
  busy: boolean;
}> = {}) {
  const fixture = TestBed.createComponent(HostComponent);
  const c = fixture.componentInstance;
  if (overrides.open !== undefined) c.open.set(overrides.open);
  if (overrides.title !== undefined) c.title.set(overrides.title);
  if (overrides.confirmLabel !== undefined) c.confirmLabel.set(overrides.confirmLabel);
  if (overrides.destructive !== undefined) c.destructive.set(overrides.destructive);
  if ('typeToConfirm' in overrides) c.typeToConfirm.set(overrides.typeToConfirm);
  if (overrides.busy !== undefined) c.busy.set(overrides.busy);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

async function settle(fixture: Awaited<ReturnType<typeof create>>) {
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('ConfirmDialogComponent', () => {
  it('renders nothing when closed', async () => {
    const fixture = await create({ open: false });
    expect(fixture.nativeElement.querySelector('h2')).toBeNull();
  });

  it('renders the title and projected content when open', async () => {
    const fixture = await create();
    expect(fixture.nativeElement.querySelector('h2')?.textContent?.trim()).toBe('Delete user');
    expect(fixture.nativeElement.textContent).toContain('Are you sure?');
  });

  it('confirm button is enabled with no typeToConfirm requirement', async () => {
    const fixture = await create();
    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelectorAll('button')[1];
    expect(confirmBtn.disabled).toBe(false);
  });

  it('clicking confirm emits confirmed', async () => {
    const fixture = await create();
    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelectorAll('button')[1];
    confirmBtn.click();
    expect(fixture.componentInstance.onConfirmed).toHaveBeenCalledOnce();
  });

  it('clicking cancel emits openChange(false)', async () => {
    const fixture = await create();
    const cancelBtn: HTMLButtonElement = fixture.nativeElement.querySelectorAll('button')[0];
    cancelBtn.click();
    expect(fixture.componentInstance.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('locks the confirm button until the exact typeToConfirm text is entered', async () => {
    const fixture = await create({ typeToConfirm: 'DELETE' });
    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelectorAll('button')[1];
    expect(confirmBtn.disabled).toBe(true);

    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = 'DELETE';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(confirmBtn.disabled).toBe(false);
  });

  it('disables confirm while busy', async () => {
    const fixture = await create({ busy: true });
    const confirmBtn: HTMLButtonElement = fixture.nativeElement.querySelectorAll('button')[1];
    expect(confirmBtn.disabled).toBe(true);
  });

  it('disables cancel while busy, and clicking it does not emit openChange', async () => {
    const fixture = await create({ busy: true });
    const cancelBtn: HTMLButtonElement = fixture.nativeElement.querySelectorAll('button')[0];
    expect(cancelBtn.disabled).toBe(true);
    cancelBtn.click();
    expect(fixture.componentInstance.onOpenChange).not.toHaveBeenCalled();
  });

  it('ignores a backdrop click while busy', async () => {
    const fixture = await create({ busy: true });
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    overlay.click();
    expect(fixture.componentInstance.onOpenChange).not.toHaveBeenCalled();
  });

  it('ignores Escape while busy', async () => {
    const fixture = await create({ busy: true });
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(fixture.componentInstance.onOpenChange).not.toHaveBeenCalled();
  });

  it('resets the typed confirmation text once closed', async () => {
    const fixture = await create({ typeToConfirm: 'DELETE' });
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    input.value = 'DEL';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.open.set(false);
    await settle(fixture);

    fixture.componentInstance.open.set(true);
    await settle(fixture);

    const reopenedInput: HTMLInputElement = fixture.nativeElement.querySelector('input');
    expect(reopenedInput.value).toBe('');
  });

  it('has dialog semantics: role, aria-modal, and a label pointing at the title', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(overlay).toBeTruthy();
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    const title = fixture.nativeElement.querySelector('h2');
    expect(title.id).toBe(overlay.getAttribute('aria-labelledby'));
  });

  it('moves focus into the overlay when opened', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    expect(document.activeElement).toBe(overlay);
  });

  it('emits openChange(false) when Escape is pressed', async () => {
    const fixture = await create();
    const overlay: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
    overlay.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(fixture.componentInstance.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('the type-to-confirm input is programmatically associated with its label', async () => {
    const fixture = await create({ typeToConfirm: 'DELETE' });
    const label: HTMLLabelElement = fixture.nativeElement.querySelector('label');
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input');
    // Wrapping (rather than a for/id pair) is itself a valid, simpler way
    // to associate a <label> with its control.
    expect(label.contains(input)).toBe(true);
  });
});
