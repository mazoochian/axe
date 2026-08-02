import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { PagerComponent } from './pager';

@Component({
  selector: 'test-host',
  imports: [PagerComponent],
  template: `
    <app-pager
      [page]="page()"
      [pageSize]="pageSize()"
      [total]="total()"
      [count]="count()"
      [hasNext]="hasNext()"
      (prev)="onPrev()"
      (next)="onNext()"
      (pageSizeChange)="onPageSizeChange($event)"
    />
  `,
})
class HostComponent {
  // Signals (not plain fields) so that mutating them after the initial
  // render reliably notifies Angular's zoneless change-detection graph —
  // see note in confirm-dialog.spec.ts for why a plain field can silently
  // fail to propagate to a child input on a later detectChanges() pass.
  page = signal(0);
  pageSize = signal(50);
  total = signal(120);
  count = signal(50);
  hasNext = signal(true);

  onPrev = vi.fn();
  onNext = vi.fn();
  onPageSizeChange = vi.fn();
}

async function create() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

async function settle(fixture: Awaited<ReturnType<typeof create>>) {
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('PagerComponent', () => {
  it('shows a 1-based range label and the total', async () => {
    const fixture = await create();
    expect(fixture.nativeElement.textContent).toContain('1–50 of 120');
  });

  it('shows 0 when the page is empty', async () => {
    const fixture = await create();
    fixture.componentInstance.count.set(0);
    await settle(fixture);
    expect(fixture.nativeElement.textContent).toContain('0 of 120');
  });

  it('computes the range label correctly on a later page', async () => {
    const fixture = await create();
    fixture.componentInstance.page.set(2);
    fixture.componentInstance.count.set(20);
    await settle(fixture);
    // page*pageSize+1 .. page*pageSize+count = 101..120
    expect(fixture.nativeElement.textContent).toContain('101–120 of 120');
  });

  it('disables Prev on the first page and enables it later', async () => {
    const fixture = await create();
    const [prevBtn] = fixture.nativeElement.querySelectorAll('button');
    expect(prevBtn.disabled).toBe(true);
    fixture.componentInstance.page.set(1);
    await settle(fixture);
    expect(prevBtn.disabled).toBe(false);
  });

  it('disables Next when hasNext is false', async () => {
    const fixture = await create();
    fixture.componentInstance.hasNext.set(false);
    await settle(fixture);
    const buttons = fixture.nativeElement.querySelectorAll('button');
    const nextBtn = buttons[1];
    expect(nextBtn.disabled).toBe(true);
  });

  it('emits prev/next on click', async () => {
    const fixture = await create();
    fixture.componentInstance.page.set(1);
    await settle(fixture);
    const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
    buttons[0].click();
    expect(fixture.componentInstance.onPrev).toHaveBeenCalledOnce();
    buttons[1].click();
    expect(fixture.componentInstance.onNext).toHaveBeenCalledOnce();
  });

  it('emits pageSizeChange as a number when the select changes', async () => {
    const fixture = await create();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select');
    select.value = '100';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(fixture.componentInstance.onPageSizeChange).toHaveBeenCalledWith(100);
  });

  it('the page-size select is wrapped in a label (not just adjacent text)', async () => {
    const fixture = await create();
    const label: HTMLLabelElement = fixture.nativeElement.querySelector('label');
    const select = fixture.nativeElement.querySelector('select');
    expect(label.contains(select)).toBe(true);
    expect(label.textContent).toContain('Rows');
  });
});
