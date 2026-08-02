import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FlagComponent, type FlagTone } from './flag';

@Component({
  selector: 'test-host',
  imports: [FlagComponent],
  template: `<app-flag [label]="label()" [tone]="tone()" />`,
})
class HostComponent {
  label = signal('Guest');
  tone = signal<FlagTone>('muted');
}

async function create() {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture;
}

describe('FlagComponent', () => {
  it('renders the label text', async () => {
    const fixture = await create();
    expect(fixture.nativeElement.textContent.trim()).toBe('Guest');
  });

  it.each([
    ['danger', 'text-destructive'],
    ['warn', 'text-primary'],
    ['ok', 'text-secondary-foreground'],
    ['muted', 'text-muted-foreground'],
  ] as [FlagTone, string][])('applies the %s tone class', async (tone, expectedClass) => {
    const fixture = await create();
    fixture.componentInstance.tone.set(tone);
    fixture.detectChanges();
    await fixture.whenStable();
    const span = fixture.nativeElement.querySelector('span');
    expect(span.className).toContain(expectedClass);
  });
});
