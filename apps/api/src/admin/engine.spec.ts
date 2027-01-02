import { describe, expect, it } from 'vitest';
import { type Copy, copyOf, nameOf } from '../backups/copies.js';
import { copiesOf, failureOf, waitingOf } from './engine.js';

const at = (iso: string): Copy & { size: number } => ({
  ...copyOf(nameOf(new Date(iso), 'daily', '0.3.0'))!,
  size: 2048,
});
const fail = (iso: string) => ({ at: iso, reason: 'No space left on device' });

describe('copies of the database on the page', () => {
  it('show the newest copy, whatever the order', () => {
    const c = copiesOf(14, null, [at('2027-01-01T03:00:00Z'), at('2027-01-02T03:00:00Z')], null);
    expect(c.newest).toEqual({
      at: '2027-01-02T03:00:00.000Z',
      size: 2048,
      reason: 'daily',
      version: '0.3.0',
    });
    expect(c).toMatchObject({ kept: 14, none: null, failed: null, warning: false });
    expect(waitingOf(c)).toBe(0);
  });
  it('warn of a failure after the newest copy', () => {
    const c = copiesOf(14, null, [at('2027-01-01T03:00:00Z')], fail('2027-01-02T03:00:00Z'));
    expect(c.warning).toBe(true);
    expect(waitingOf(c)).toBe(1);
  });
  it('warn of a failure without any copy', () => {
    expect(copiesOf(14, null, [], fail('2027-01-02T03:00:00Z')).warning).toBe(true);
  });
  it('keep showing an older failure without a warning once a copy works', () => {
    const c = copiesOf(14, null, [at('2027-01-02T04:00:00Z')], fail('2027-01-02T03:00:00Z'));
    expect(c.failed).toEqual(fail('2027-01-02T03:00:00Z'));
    expect(c.warning).toBe(false);
  });
  it('take a copy in the same second as a failure as the later one', () => {
    expect(copiesOf(14, null, [at('2027-01-02T03:00:00Z')], fail('2027-01-02T03:00:00.700Z')).warning).toBe(
      false,
    );
  });
  it('say why there is no place', () => {
    expect(copiesOf(14, 'locked', [], null)).toMatchObject({ none: 'locked', newest: null, warning: false });
  });
});

describe('a saved failure', () => {
  it('is read back', () => {
    expect(failureOf(JSON.stringify(fail('2027-01-02T03:00:00Z')))).toEqual(fail('2027-01-02T03:00:00Z'));
  });
  it.each([undefined, '', 'not json', '{"at":"never","reason":"x"}', '{"at":"2027-01-02T03:00:00Z"}'])(
    'is none for %s',
    (v) => expect(failureOf(v)).toBeNull(),
  );
});
