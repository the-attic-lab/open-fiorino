import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Announcer } from './announcer';
import { iconPath } from './drawing/icon-path';
import { Notice } from './notice';

@Component({
  imports: [Notice],
  template: `
    @if (shown()) {
      <ui-notice [kind]="kind()">{{ text() }}</ui-notice>
    }
  `,
})
class Host {
  readonly shown = signal(false);
  readonly kind = signal<'info' | 'success' | 'warning' | 'error'>('success');
  readonly text = signal('Zapisane.');
}

const region = () => document.querySelector<HTMLElement>('body > [data-announcer]')!.dataset['announcer'];

describe('a notice and screen readers', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.querySelectorAll('body > [data-announcer]').forEach((e) => e.remove());
  });

  function open() {
    const fixture = TestBed.createComponent(Host);
    TestBed.inject(Announcer).screenOpened();
    return fixture;
  }
  const act = () => {
    vi.advanceTimersByTime(5);
    document.dispatchEvent(new Event('click'));
  };
  async function settle(fixture: ReturnType<typeof open>) {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(100);
  }

  it('says what appears after an action in the shared region, also when its words change', async () => {
    const f = open();
    act();
    f.componentInstance.shown.set(true);
    await settle(f);
    expect(region()).toBe('Zapisane.');
    const notice = f.nativeElement.querySelector('ui-notice') as HTMLElement;
    expect(notice.hasAttribute('role')).toBe(false);
    f.componentInstance.text.set('Usunięte.');
    await settle(f);
    expect(region()).toBe('Usunięte.');
  });

  it('keeps quiet about one that was there from the start', async () => {
    const f = open();
    f.componentInstance.shown.set(true);
    await settle(f);
    expect(region()).toBe('');
  });

  it('lets an error interrupt by itself', async () => {
    const f = open();
    act();
    f.componentInstance.kind.set('error');
    f.componentInstance.shown.set(true);
    await settle(f);
    expect(region()).toBe('');
    expect((f.nativeElement.querySelector('ui-notice') as HTMLElement).getAttribute('role')).toBe('alert');
  });
});

describe('the kinds of a notice', () => {
  it('each wears its own icon, so colour is never the only sign', () => {
    const f = TestBed.createComponent(Host);
    f.componentInstance.shown.set(true);
    const drawn = (['info', 'success', 'warning', 'error'] as const).map((kind) => {
      f.componentInstance.kind.set(kind);
      f.detectChanges();
      const notice = f.nativeElement.querySelector('ui-notice') as HTMLElement;
      expect(notice.classList).toContain(kind);
      return notice.querySelector('.mark path')!.getAttribute('d');
    });
    expect(drawn).toEqual([iconPath('info'), iconPath('success'), iconPath('warning'), iconPath('error')]);
  });
});
