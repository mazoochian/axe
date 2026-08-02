import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { PageHeaderComponent } from './page-header';

@Component({
  selector: 'test-host',
  imports: [PageHeaderComponent],
  template: `
    <app-page-header [title]="title()" [description]="description()">
      <button type="button">Action</button>
    </app-page-header>
  `,
})
class HostComponent {
  title = signal('Users');
  description = signal<string | undefined>('Manage accounts');
}

async function create() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

describe('PageHeaderComponent', () => {
  it('renders the title and description', async () => {
    const fixture = await create();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Users');
    expect(el.querySelector('p')?.textContent?.trim()).toBe('Manage accounts');
  });

  it('omits the description paragraph when none is given', async () => {
    const fixture = await create();
    fixture.componentInstance.description.set(undefined);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('p')).toBeNull();
  });

  it('projects content into the header', async () => {
    const fixture = await create();
    expect(fixture.nativeElement.querySelector('button')?.textContent?.trim()).toBe('Action');
  });
});
