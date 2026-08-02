import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { IconComponent } from './icon';

@Component({
  selector: 'test-host',
  imports: [IconComponent],
  template: `<app-icon [name]="name()" [size]="size()" [className]="className()" />`,
})
class HostComponent {
  // Signals so mutating after the initial render reliably notifies
  // Angular's zoneless change-detection graph (see confirm-dialog.spec.ts).
  name = signal('flag');
  size = signal(16);
  className = signal('');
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

describe('IconComponent', () => {
  it('renders an svg with the requested size', async () => {
    const fixture = await create();
    const svg: SVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.getAttribute('width')).toBe('16');
    expect(svg.getAttribute('height')).toBe('16');
  });

  it('inlines path data for a known icon name', async () => {
    const fixture = await create();
    const svg: SVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.innerHTML).toContain('<path');
  });

  it('renders an empty svg for an unknown icon name without throwing', async () => {
    const fixture = await create();
    fixture.componentInstance.name.set('not-a-real-icon');
    await settle(fixture);
    const svg: SVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.innerHTML.trim()).toBe('');
  });

  it('applies the className input to the svg', async () => {
    const fixture = await create();
    fixture.componentInstance.className.set('text-primary');
    await settle(fixture);
    const svg: SVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.getAttribute('class')).toContain('text-primary');
  });

  it('defaults to size 16 when none is given', async () => {
    @Component({
      selector: 'test-host-default',
      imports: [IconComponent],
      template: `<app-icon name="check" />`,
    })
    class DefaultHost {}

    const fixture = TestBed.createComponent(DefaultHost);
    fixture.detectChanges();
    await fixture.whenStable();
    const svg: SVGElement = fixture.nativeElement.querySelector('svg');
    expect(svg.getAttribute('width')).toBe('16');
  });
});
