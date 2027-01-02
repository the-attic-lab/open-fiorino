import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../db/db.service.js';
import { AccessLinks } from './access-links.js';
import { AuthService, maskEmail } from './auth.service.js';
import { Ways } from './ways.js';
// Hundreds of guesses, so without the cost of a real hash.
vi.mock('./password.js', async (original) => ({
  ...(await original<typeof import('./password.js')>()),
  hashPassword: async (p: string) => `hash of ${p}`,
  checkPassword: async (p: string, stored: string) => ({ ok: stored === `hash of ${p}`, old: false }),
}));

const PASSWORD = 'zielony-rower';
const person = {
  id: 7,
  email: 'ola@example.com',
  name: 'Ola',
  twoFactor: false,
  language: 'auto' as const,
  lastLanguage: null,
  password_hash: `hash of ${PASSWORD}`,
};

/** Knows one person; every write answers with one row. */
const db = {
  one: async (sql: string, params: unknown[]) =>
    /lower\(u\.email\)|FROM users WHERE id/.test(sql) &&
    [person.email, person.id].includes(params[0] as never)
      ? { ...person }
      : undefined,
  query: async (sql: string) => (/RETURNING/.test(sql) ? [{ id: 1 }] : []),
  first: async () => ({ id: 3 }),
  tx: async (work: (q: unknown) => unknown) => work(db),
} as unknown as Db;

let lines: string[];
beforeEach(() => {
  lines = [];
  vi.spyOn(Logger.prototype, 'log').mockImplementation((line: string) => void lines.push(line));
});
afterEach(() => vi.restoreAllMocks());

const wrong = (auth: AuthService, client: string, email = person.email) =>
  auth.login(email, 'nie-to-haslo', client).then(
    () => 'signed in',
    (e: Error) => e.message,
  );
const BLOCKED = /Za dużo nieudanych prób/;

describe('limits of signing in', () => {
  it('block an e-mail only for the address that guesses', async () => {
    const auth = new AuthService(db, new AccessLinks(db), new Ways(db));
    for (let i = 0; i < 5; i++) expect(await wrong(auth, 'a')).not.toMatch(BLOCKED);
    expect(await wrong(auth, 'a')).toMatch(BLOCKED);
    await expect(auth.login(person.email, PASSWORD, 'a')).rejects.toThrow(BLOCKED);
    expect(await auth.login(person.email, PASSWORD, 'b')).toMatchObject({ id: 7 });
  });

  it('stop one address over all e-mails, before it locks anyone out', async () => {
    const auth = new AuthService(db, new AccessLinks(db), new Ways(db));
    let checked = 0;
    for (let i = 0; i < 40; i++) if (!BLOCKED.test(await wrong(auth, 'a', `x${i}@example.com`))) checked++;
    expect(checked).toBe(30);
    // Blocked tries do not use up the limit of a person.
    for (let i = 0; i < 200; i++) await wrong(auth, 'a');
    expect(await auth.login(person.email, PASSWORD, 'b')).toMatchObject({ id: 7 });
  });

  it('stop many addresses that guess one password together', async () => {
    const auth = new AuthService(db, new AccessLinks(db), new Ways(db));
    let checked = 0;
    for (let i = 0; i < 110; i++) if (!BLOCKED.test(await wrong(auth, `address-${i}`))) checked++;
    expect(checked).toBe(100);
  });
});

describe('the log of access', () => {
  it('has one line for each event, with the person and none of their secrets', async () => {
    const auth = new AuthService(db, new AccessLinks(db), new Ways(db));
    const user = { ...person, householdId: 1, role: 'owner' as const, household: 'Dom', serverAdmin: false };
    const events: [() => Promise<unknown>, RegExp][] = [
      [() => auth.login(person.email, PASSWORD, 'a'), /^person 7: signed in$/],
      [() => wrong(auth, 'a'), /^person 7: sign-in failed/],
      [() => wrong(auth, 'a', 'obcy@example.com'), /^unknown person: sign-in failed/],
      [() => auth.changeEmail(7, 'nowy@example.com'), /^person 7: e-mail changed$/],
      [() => auth.changePassword(user, 'czerwony-dom', '', true), /^person 7: password changed, MCP/],
      [() => auth.createToken(7, 'Agent', 'read'), /^person 7: MCP token 3 created \(read\)$/],
      [() => auth.deleteToken(7, 3), /^person 7: MCP token 3 revoked$/],
      [() => auth.confirmWithPassword(7, 'sesja', 'zle').catch(() => 0), /^person 7: wrong password/],
      [() => auth.closeAllSessions(7, false), /^person 7: signed out everywhere$/],
    ];
    for (const [act, line] of events) {
      lines = [];
      await act();
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(line);
      expect(lines[0]).not.toMatch(/example\.com|zielony|czerwony|nie-to|123456|openfiorino_/);
    }
    for (let i = 0; i < 4; i++) await wrong(auth, 'z');
    await wrong(auth, 'z');
    lines = [];
    await wrong(auth, 'z');
    expect(lines).toEqual(['person 7: sign-in blocked after too many tries']);
  });
});

describe('maskEmail', () => {
  it('leaves the first letters and the ending', () => {
    expect(maskEmail('ewa.nowak@poczta.example.com')).toBe('e•••@p•••.com');
    expect(maskEmail('a@b.pl')).toBe('a•••@b•••.pl');
    expect(maskEmail('"x@y"@example.org')).toBe('"•••@e•••.org');
  });
});
