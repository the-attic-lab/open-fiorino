import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { detectTransfers } from '../bank/transfers.js';
import { lookOnly, type Member, type Role, type Whose } from '../common/access.js';
import { Db, type Queryable } from '../db/db.service.js';
import { type MemberRow, onLeave, type RunnerRow, serverHeir } from '../household/engine.js';
import { AccessLinks, type LinkOwner } from './access-links.js';
import { Attempts } from './attempts.js';
import { checkPassword, guessable, hashPassword } from './password.js';
import { note } from './journal.js';
import { lockRunners, markRunner } from './server-admin.js';
import { setSession } from './cookies.js';
import { deviceName } from './device.js';
import { matchStep, newSecret, normalizeCode, otpauthUri, recoveryCodes } from './totp.js';
import type { Door, Entrance, FirstWay } from './doors.js';
import { passkeysOf } from './passkey-list.js';
import { sha } from './tokens.js';
import { Ways, type WayName } from './ways.js';
import { type Language, type LanguageChoice, plural, problem, tr } from '../i18n/texts.js';

export const SESSION_DAYS = 30;

/** What SIGNUP says: `first` (default) takes the first account only, `open` anyone, `closed` nobody. */
export const signupMode = () => process.env['SIGNUP'] || 'first';

/** What the link of an invitation shows before the new person sets a password. */
export interface Invitation {
  /** Masked: whoever has the link sees it before anyone proves to be the invited person. */
  email: string;
  role: Role;
}

/** `e•••@e•••.com`: enough for its owner to know the address, not for anyone else to learn it. */
export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.split(/@(?=[^@]*$)/);
  return `${name.slice(0, 1)}•••@${domain.slice(0, 1)}•••${/\.[^.]+$/.exec(domain)?.[0] ?? ''}`;
}

const parseWhose = (w: string | null): Whose => (w === null || w === 'shared' ? w : Number(w));

export const TOKEN_SCOPES = ['read', 'write'] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

export interface User extends Member {
  email: string;
  name: string;
  household: string;
  twoFactor: boolean;
  /** What the person chose to read the server's texts in. */
  language: LanguageChoice;
  /** The language their app spoke last; work without the app falls back to it. */
  lastLanguage: Language | null;
  /** Set when the request came with an API token. */
  tokenScope?: TokenScope;
  /** Runs the server: a mark apart from the role in the home, with no right in any home. */
  serverAdmin: boolean;
}

export interface Session {
  id: number;
  device: string;
  createdAt: string;
  usedAt: string;
  current: boolean;
}

const MINUTE = 60_000;
/** Accounts one address may make in an hour; opening and using invitations have three times as many tries. */
export const NEW_ACCOUNTS = Number(process.env['NEW_ACCOUNTS_PER_HOUR'] || 10);
/** A session nobody uses ends after this many days, before its last day. */
export const IDLE_DAYS = 14;

/** Counts one try of a limited action or answers 429 with when to come back. */
export function takeOr429(attempts: Attempts, client: string): void {
  if (attempts.take(client)) return;
  const minutes = plural(attempts.minutes(client), 'auth.minuteCount');
  throw new HttpException(
    { message: tr('auth.tooManyRequests', { minutes }), code: 'auth.tooManyRequests' },
    429,
  );
}

/** A new password is not one anybody would try first; its length is checked with the form. */
function requireStrong(password: string, own: string[]): void {
  if (!guessable(password, own)) return;
  const message = tr('auth.passwordGuessable');
  throw new BadRequestException({ message, code: 'auth.passwordGuessable', fields: { password: message } });
}

const fieldProblem = (field: string, code: 'auth.giveCode') => ({
  message: tr(code),
  code,
  fields: { [field]: tr(code) },
});

const FIELDS =
  'u.id, u.email, u.name, h.name AS household, u.household_id AS "householdId", u.role, u.totp_secret IS NOT NULL AS "twoFactor", u.language, u.last_language AS "lastLanguage", u.server_admin AS "serverAdmin"';
/** Minutes a proof that it is the person lasts, in one session. */
export const CONFIRMED_MINUTES = 5;
const FRESH = `confirmed_at > now() - interval '${CONFIRMED_MINUTES} minutes'`;
/** SQL: a session is neither past its last day nor unused for long. */
const LIVE = `(expires_at > now() AND used_at > now() - interval '${IDLE_DAYS} days')`;
const USERS = 'users u JOIN households h ON h.id = u.household_id AND u.disabled_at IS NULL';
const OPEN_INVITE = 'i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()';

@Injectable()
export class AuthService {
  /** Compared with when there is no account or it has no password, so an answer takes as long as any other. */
  private readonly dummy = hashPassword(randomBytes(32).toString('hex'));
  /** Wrong passwords of one e-mail from one address, and codes and passwords inside a session: five a minute. */
  private readonly attempts = new Attempts();
  /** Wrong passwords from one address for any e-mail; fewer than `byEmail`, so one address never locks a person out. */
  private readonly byClient = new Attempts(30, 60 * MINUTE);
  /** Wrong passwords for one e-mail from any address, so that many addresses together cannot guess freely. */
  private readonly byEmail = new Attempts(100, 60 * MINUTE);
  private readonly newAccounts = new Attempts(NEW_ACCOUNTS, 60 * MINUTE);
  private readonly invites = new Attempts(3 * NEW_ACCOUNTS, 60 * MINUTE);

  constructor(
    private readonly db: Db,
    private readonly links: AccessLinks,
    private readonly ways: Ways,
  ) {}

  /** SIGNUP: `first` (default) stops after the first account, `open` lets anyone in, `closed` nobody. */
  async signup(): Promise<{ open: boolean; first: boolean; methods: ReturnType<Ways['offered']> }> {
    const first = !(await this.db.one('SELECT 1 FROM users LIMIT 1'));
    return {
      open: signupMode() === 'open' || (this.onlyFirst() && first),
      first,
      methods: this.ways.offered(),
    };
  }

  /** Opens a session for the person and gives its cookie. */
  async enter(user: User, req: Request, res: Response): Promise<User> {
    setSession(req, res, await this.openSession(user.id, req.headers['user-agent']), SESSION_DAYS);
    return user;
  }

  /** Counts a try to sign in from this address, whatever the way; refuses after too many. */
  countTry(client: string): void {
    if (this.byClient.take(client)) return;
    note('sign-in blocked after too many tries');
    throw new UnauthorizedException(tr('auth.tooManyTries'));
  }

  /** The try was fine after all. */
  forgetTry(client: string): void {
    this.byClient.undo(client);
  }

  /** Undefined also when access in the home was withdrawn. */
  person(userId: number): Promise<User | undefined> {
    return this.db.one<User>(`SELECT ${FIELDS} FROM ${USERS} WHERE u.id = $1`, [userId]);
  }

  private onlyFirst(): boolean {
    return signupMode() === 'first';
  }

  private async mayRegister(): Promise<void> {
    if (!(await this.signup()).open) throw new ForbiddenException(problem('auth.signupClosed'));
  }

  /**
   * Lets in somebody who could not sign in: a new account, an invitation or a one-time link, with what they will sign
   * in with next time. `proved`: the code of two-step sign-in was given a step earlier.
   */
  comeIn(door: Door, way: FirstWay, client: string, proved = false): Promise<User> {
    if (door.kind === 'register') return this.register(door, way, client);
    return door.kind === 'join'
      ? this.join(door, way, client)
      : this.useAccessLink(door, way, client, proved);
  }

  /** Whether the door is open at all, before anyone says who they are; for a one-time link also whose it is. */
  async mayEnter(door: Entrance, client: string): Promise<LinkOwner | undefined> {
    if (door.kind === 'register') await this.mayRegister();
    if (door.kind === 'join') await this.openInvite(door.token, client);
    if (door.kind !== 'access') return undefined;
    const owner = await this.linkOwner(door.token, client);
    await this.linkCode(owner, door.code);
    return owner;
  }

  /** The same checks without letting anyone in: for a way that needs a step on the device first. Uses nothing up. */
  async lookThrough(door: Door, client: string): Promise<{ email: string; name: string; id?: number }> {
    const owner = await this.mayEnter(door, client);
    if (door.kind === 'access') return owner!;
    const email = door.kind === 'join' ? (await this.openInvite(door.token, client)).email : door.email;
    if (await this.db.one('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email])) {
      // As expensive as an account, so nobody can go through a list of addresses here.
      takeOr429(this.newAccounts, client);
      throw new ConflictException(problem('auth.accountExists'));
    }
    return { email, name: door.name };
  }

  /** A password as the first way of signing in. */
  passwordWay(password: string): FirstWay {
    return {
      name: 'password',
      fits: (own) => requireStrong(password, own),
      ready: async () => {
        const hash = await hashPassword(password);
        return (q, id) => q.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, hash]);
      },
    };
  }

  /** A new account with a home of its own. */
  private async register(
    { email, name }: Omit<Extract<Door, { kind: 'register' }>, 'kind'>,
    way: FirstWay,
    client: string,
  ): Promise<User> {
    await this.mayRegister();
    way.fits?.([email, name]);
    takeOr429(this.newAccounts, client);
    const write = await way.ready();
    return this.db.tx(async (q) => {
      if (this.onlyFirst()) {
        // Of several sign-ups at the same moment one gets here first; the others see its account.
        await q.query('SELECT pg_advisory_xact_lock(4401)');
        const [taken] = await q.query('SELECT 1 FROM users LIMIT 1');
        if (taken) throw new ForbiddenException(problem('auth.signupClosed'));
      }
      const [user] = await q.query<User>(
        `WITH h AS (INSERT INTO households DEFAULT VALUES RETURNING id, name),
              u AS (INSERT INTO users (email, name, household_id, role)
                    SELECT $1, $2, h.id, 'owner' FROM h ON CONFLICT DO NOTHING RETURNING *)
         SELECT ${FIELDS} FROM u JOIN h ON h.id = u.household_id`,
        [email, name],
      );
      if (!user) throw new ConflictException(problem('auth.accountExists'));
      await write(q, user.id);
      note('account created', user.id);
      return user;
    });
  }

  /** With two-step sign-in on, a right password without a code gives `twoFactor` and no user. */
  async login(
    email: string,
    password: string,
    client: string,
    code?: string,
  ): Promise<User | { twoFactor: true }> {
    const address = email.toLowerCase();
    const key = `${address}|${client}`;
    const limits = [
      [this.attempts, key],
      [this.byClient, client],
      [this.byEmail, address],
    ] as const;
    // A refused try is not counted further on, or a blocked address could still use up the limit of the person.
    const locked = !limits.every(([a, k]) => a.take(k));
    const row = await this.db.one<User & { password_hash: string | null }>(
      `SELECT ${FIELDS}, u.password_hash FROM ${USERS} WHERE lower(u.email) = $1`,
      [address],
    );
    if (locked) {
      note('sign-in blocked after too many tries', row?.id);
      throw new UnauthorizedException(tr('auth.tooManyTries'));
    }
    const { ok, old } = await checkPassword(password, row?.password_hash ?? (await this.dummy));
    if (!row?.password_hash || !ok) {
      note('sign-in failed: wrong password', row?.id);
      throw new UnauthorizedException(problem('auth.wrongCredentials'));
    }
    this.attempts.succeeded(key);
    this.byClient.undo(client);
    this.byEmail.undo(address);
    if (old) await this.setPassword(this.db, row.id, password);
    const { password_hash: _, ...user } = row;
    if (user.twoFactor) {
      if (!code) return { twoFactor: true };
      await this.checkCode(user.id, code, UnauthorizedException);
    }
    note('signed in', user.id);
    return user;
  }

  private async setPassword(q: Queryable, userId: number, password: string): Promise<void> {
    await q.query('UPDATE users SET password_hash = $2 WHERE id = $1', [
      userId,
      await hashPassword(password),
    ]);
  }

  /**
   * A code from the app or a recovery code, each good once. Five wrong codes in a row wait a minute,
   * like passwords.
   */
  async checkCode(
    userId: number,
    code: string,
    Fail: typeof UnauthorizedException | typeof ForbiddenException,
  ): Promise<void> {
    const key = `code:${userId}`;
    if (!this.attempts.take(key)) {
      note('code blocked after too many tries', userId);
      throw new Fail(tr('auth.tooManyTries'));
    }
    if (!(await this.useCode(userId, code))) {
      note('wrong code', userId);
      throw new Fail(tr('auth.wrongCode'));
    }
    this.attempts.succeeded(key);
  }

  private async useCode(userId: number, code: string): Promise<boolean> {
    const row = await this.db.one<{ secret: string; last: string | null }>(
      'SELECT totp_secret AS secret, totp_last_step AS last FROM users WHERE id = $1',
      [userId],
    );
    if (!row?.secret) return false;
    const step = matchStep(row.secret, code.trim(), Date.now(), row.last === null ? null : Number(row.last));
    if (step !== null) {
      // The condition again in SQL, so two requests with the same code cannot both pass.
      return !!(await this.db.one(
        `UPDATE users SET totp_last_step = $2 WHERE id = $1 AND coalesce(totp_last_step, -1) < $2 RETURNING 1`,
        [userId, step],
      ));
    }
    return !!(await this.db.one(
      'DELETE FROM recovery_codes WHERE user_id = $1 AND code_hash = $2 RETURNING 1',
      [userId, sha(normalizeCode(code))],
    ));
  }

  /** A new secret waits until a code from the app confirms it; it is only ever shown here. */
  async startTwoFactor(user: User): Promise<{ secret: string; uri: string }> {
    if (user.twoFactor) throw new ConflictException(problem('auth.twoFactorAlreadyOn'));
    const secret = newSecret();
    await this.db.query('UPDATE users SET totp_pending_secret = $2 WHERE id = $1', [user.id, secret]);
    return { secret, uri: otpauthUri(secret, user.email) };
  }

  /** The recovery codes are returned once; only their hashes stay. */
  async enableTwoFactor(userId: number, code: string): Promise<{ recoveryCodes: string[] }> {
    const key = `code:${userId}`;
    if (!this.attempts.take(key)) throw new ForbiddenException(tr('auth.tooManyTries'));
    const row = await this.db.one<{ pending: string | null; enabled: boolean }>(
      'SELECT totp_pending_secret AS pending, totp_secret IS NOT NULL AS enabled FROM users WHERE id = $1',
      [userId],
    );
    if (row?.enabled) throw new ConflictException(problem('auth.twoFactorAlreadyOn'));
    if (!row?.pending) throw new ConflictException(problem('auth.startOver'));
    const step = matchStep(row.pending, code.trim(), Date.now(), null);
    if (step === null) {
      throw new ForbiddenException(problem('auth.wrongCodeClock'));
    }
    this.attempts.succeeded(key);
    const codes = recoveryCodes();
    await this.db.tx(async (q) => {
      await q.query(
        `UPDATE users SET totp_secret = totp_pending_secret, totp_pending_secret = NULL, totp_last_step = $2
         WHERE id = $1`,
        [userId, step],
      );
      await q.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
      await q.query('INSERT INTO recovery_codes (user_id, code_hash) SELECT $1, unnest($2::text[])', [
        userId,
        codes.map((c) => sha(normalizeCode(c))),
      ]);
    });
    note('two-step sign-in turned on', userId);
    return { recoveryCodes: codes };
  }

  /** The code is asked for as well: a proof by the password alone must not take the second step away. */
  async disableTwoFactor(userId: number, code: string): Promise<void> {
    await this.checkCode(userId, code, ForbiddenException);
    await this.removeTwoFactor(userId);
    note('two-step sign-in turned off', userId);
  }

  /** The key and the backup codes together; who may do it was checked before. */
  async removeTwoFactor(userId: number): Promise<void> {
    await this.db.tx(async (q) => {
      await q.query(
        `UPDATE users SET totp_secret = NULL, totp_pending_secret = NULL, totp_last_step = NULL WHERE id = $1`,
        [userId],
      );
      await q.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
    });
  }

  async changeEmail(userId: number, email: string): Promise<User | undefined> {
    const taken = await this.db.one('SELECT 1 FROM users WHERE lower(email) = lower($1) AND id <> $2', [
      email,
      userId,
    ]);
    if (taken) throw new ConflictException(problem('auth.emailTaken'));
    await this.db.query('UPDATE users SET email = $2 WHERE id = $1', [userId, email]);
    note('e-mail changed', userId);
    return this.person(userId);
  }

  /** Ways this person can prove that it is them, and whether this session just did. */
  async confirmation(userId: number, token: string): Promise<{ fresh: boolean; methods: WayName[] }> {
    const [fresh, methods] = await Promise.all([this.isFresh(token), this.ways.of(userId)]);
    return { fresh, methods };
  }

  /** The proof belongs to this session alone and lasts a few minutes. */
  async confirmWithPassword(userId: number, token: string, password: string): Promise<void> {
    await this.verifyPassword(userId, password);
    await this.confirmed(userId, token);
  }

  /** Whoever calls it has just checked the person. */
  confirmed(userId: number, token: string): Promise<void> {
    return this.confirmedSession(userId, sha(token));
  }

  /** The same for a session known by the hash of its token. */
  async confirmedSession(userId: number, hash: string): Promise<void> {
    await this.db.query('UPDATE sessions SET confirmed_at = now() WHERE token_hash = $1 AND user_id = $2', [
      hash,
      userId,
    ]);
  }

  async isOpen(userId: number, hash: string | undefined): Promise<boolean> {
    if (!hash) return false;
    return !!(await this.db.one(`SELECT 1 FROM sessions WHERE token_hash = $1 AND user_id = $2 AND ${LIVE}`, [
      hash,
      userId,
    ]));
  }

  /** Refuses a sensitive action until the person proves again that it is them; the web app then asks. */
  async requireConfirmed(token: string | undefined): Promise<void> {
    if (!token || !(await this.isFresh(token))) throw new ForbiddenException(problem('auth.confirm'));
  }

  private async isFresh(token: string): Promise<boolean> {
    return !!(await this.db.one(`SELECT 1 FROM sessions WHERE token_hash = $1 AND ${FRESH}`, [sha(token)]));
  }

  /** Same lockout as login, so a stolen session cannot guess the password. */
  private async verifyPassword(userId: number, password: string): Promise<void> {
    const key = `user:${userId}`;
    if (!this.attempts.take(key)) {
      note('password blocked after too many tries', userId);
      throw new UnauthorizedException(tr('auth.tooManyTries'));
    }
    const row = await this.db.one<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE id = $1',
      [userId],
    );
    const { ok } = await checkPassword(password, row?.password_hash ?? (await this.dummy));
    if (!row?.password_hash || !ok) {
      note('wrong password inside a session', userId);
      throw new ForbiddenException(problem('auth.wrongPassword'));
    }
    this.attempts.succeeded(key);
  }

  /** The household's name is the owner's to change. */
  async updateProfile(
    user: User,
    patch: { name?: string; household?: string; language?: LanguageChoice },
  ): Promise<User | undefined> {
    if (patch.household !== undefined && user.role !== 'owner') {
      throw new ForbiddenException(problem('auth.onlyOwnerRenames'));
    }
    return this.db.tx(async (q) => {
      await q.query(
        'UPDATE users SET name = coalesce($2, name), language = coalesce($3, language) WHERE id = $1',
        [user.id, patch.name ?? null, patch.language ?? null],
      );
      await q.query('UPDATE households SET name = coalesce($2, name) WHERE id = $1', [
        user.householdId,
        patch.household ?? null,
      ]);
      const [row] = await q.query<User>(`SELECT ${FIELDS} FROM ${USERS} WHERE u.id = $1`, [user.id]);
      return row;
    });
  }

  /** Ends every other session, the one in `keepToken` stays; `agents` also revokes the MCP tokens. */
  async changePassword(user: User, next: string, keepToken: string, agents: boolean): Promise<void> {
    requireStrong(next, [user.email, user.name]);
    const hash = await hashPassword(next);
    await this.db.tx(async (q) => {
      await q.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, hash]);
      await q.query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [
        user.id,
        sha(keepToken),
      ]);
      if (agents) await q.query('DELETE FROM api_tokens WHERE user_id = $1', [user.id]);
    });
    note(agents ? 'password changed, MCP tokens revoked' : 'password changed', user.id);
  }

  async removePassword(userId: number): Promise<void> {
    await this.ways.remove(userId, (q) =>
      q.query('UPDATE users SET password_hash = NULL WHERE id = $1', [userId]),
    );
    note('password removed', userId);
  }

  /**
   * Own accounts and loans cascade from `users`; shared ones and the household's envelopes stay for
   * the others, whose transfers are matched again without the gone accounts. The last person takes the
   * household with them. An owner who leaves hands it to a `successor` with access.
   */
  async deleteAccount(user: User, successor?: number): Promise<void> {
    await this.db.tx(async (q) => {
      await q.query('SELECT 1 FROM households WHERE id = $1 FOR UPDATE', [user.householdId]);
      const members = await q.query<MemberRow>(
        'SELECT id, role, disabled_at IS NOT NULL AS disabled FROM users WHERE household_id = $1',
        [user.householdId],
      );
      const next = onLeave(members, user.id, successor);
      if ('error' in next)
        throw new BadRequestException({ message: next.error, fields: { successor: next.error } });
      // Before a child takes over the home: as the window of removal said, a child does not get the mark.
      const runs = await this.serverAfter(q, user);
      if (runs.after === 'home') await markRunner(q, runs.heir, true, user.id);
      if ('owner' in next) await q.query(`UPDATE users SET role = 'owner' WHERE id = $1`, [next.owner]);
      // A category only they knew of goes too, unless something of the others uses it.
      await q.query(
        `DELETE FROM categories c WHERE c.user_id = $1
           AND NOT EXISTS (SELECT 1 FROM bank_tx_parts p JOIN bank_tx t ON t.id = p.tx_id
                           JOIN bank_accounts a ON a.id = t.account_id
                           WHERE a.household_id = $2 AND a.user_id IS DISTINCT FROM $1 AND p.category_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM envelope_categories e WHERE e.category_id = c.id)`,
        [user.id, user.householdId],
      );
      await q.query('DELETE FROM users WHERE id = $1', [user.id]);
      if ('household' in next && next.household === 'goes') {
        await q.query('DELETE FROM households WHERE id = $1', [user.householdId]);
        return;
      }
      await detectTransfers(q, user.householdId, true);
    });
  }

  /** Who runs the server once `user` removes their account; the window of removal says it beforehand. */
  async serverAfter(q: Queryable, user: Pick<User, 'id' | 'householdId'>) {
    const runners = await lockRunners(q);
    const home = await q.query<RunnerRow>(
      `SELECT id, role, disabled_at IS NOT NULL AS disabled, server_admin AS "serverAdmin" FROM users
       WHERE household_id = $1 ORDER BY created_at, id`,
      [user.householdId],
    );
    return serverHeir(home, user.id, runners.filter((id) => id !== user.id).length);
  }

  /** Signing in is a proof too. */
  async openSession(userId: number, userAgent?: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.db.query(`DELETE FROM sessions WHERE NOT ${LIVE}`);
    await this.db.query(
      `INSERT INTO sessions (token_hash, user_id, expires_at, user_agent, confirmed_at)
       VALUES ($1, $2, now() + make_interval(days => $3), $4, now())`,
      [sha(token), userId, SESSION_DAYS, userAgent?.slice(0, 300) ?? null],
    );
    return token;
  }

  async listSessions(userId: number, currentToken: string): Promise<Session[]> {
    const rows = await this.db.query<{
      id: string;
      ua: string | null;
      createdAt: string;
      usedAt: string;
      current: boolean;
    }>(
      `SELECT id, user_agent AS ua, created_at AS "createdAt", used_at AS "usedAt", token_hash = $2 AS current
       FROM sessions WHERE user_id = $1 AND ${LIVE} ORDER BY current DESC, created_at DESC`,
      [userId, sha(currentToken)],
    );
    return rows.map((r) => ({
      id: Number(r.id),
      device: deviceName(r.ua),
      createdAt: r.createdAt,
      usedAt: r.usedAt,
      current: r.current,
    }));
  }

  /** True when the session closed was the one asking. */
  async closeSessionById(userId: number, id: number, currentToken: string): Promise<boolean> {
    const row = await this.db.one<{ current: boolean }>(
      'DELETE FROM sessions WHERE id = $1 AND user_id = $2 RETURNING token_hash = $3 AS current',
      [id, userId, sha(currentToken)],
    );
    return !!row?.current;
  }

  /** Every device; `agents` also revokes the MCP tokens. */
  async closeAllSessions(userId: number, agents: boolean): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
    if (agents) await this.db.query('DELETE FROM api_tokens WHERE user_id = $1', [userId]);
    note(agents ? 'signed out everywhere, MCP tokens revoked' : 'signed out everywhere', userId);
  }

  async closeSession(token: string): Promise<void> {
    await this.db.query('DELETE FROM sessions WHERE token_hash = $1', [sha(token)]);
  }

  async userBySession(token: string): Promise<User | undefined> {
    const row = await this.db.one<User & { whose: string | null; stale: boolean }>(
      `SELECT ${FIELDS}, s.whose, s.used_at < now() - interval '1 hour' AS stale
       FROM sessions s JOIN ${USERS} ON u.id = s.user_id WHERE s.token_hash = $1 AND ${LIVE}`,
      [sha(token)],
    );
    if (!row) return undefined;
    const { stale, whose, ...user } = row;
    // Once an hour is enough to tell an unused session, and keeps reading from writing.
    if (stale) await this.db.query('UPDATE sessions SET used_at = now() WHERE token_hash = $1', [sha(token)]);
    return { ...user, whose: parseWhose(whose) };
  }

  /** Kept only when it changes, so reading never writes. */
  async rememberLanguage(user: User, sent: Language): Promise<void> {
    if (user.lastLanguage === sent) return;
    await this.db.query('UPDATE users SET last_language = $2 WHERE id = $1', [user.id, sent]);
  }

  /** "Whose money" belongs to this device only, so another device keeps its own choice. */
  async setWhose(token: string, whose: Whose): Promise<void> {
    await this.db.query('UPDATE sessions SET whose = $2 WHERE token_hash = $1', [
      sha(token),
      whose === null ? null : String(whose),
    ]);
  }

  /** What the page of a one-time link shows. A link used, replaced, expired or made up is the same: unknown. */
  async accessLink(token: string, client: string) {
    const { id, email, twoFactor } = await this.linkOwner(token, client);
    const [ways, passkeys] = await Promise.all([
      this.ways.of(id),
      this.ways.on('passkey') ? passkeysOf(this.db, id) : [],
    ]);
    // Names of the keys let the person say which are lost; whoever has the link may enter anyway.
    return { email: maskEmail(email), twoFactor, isNew: !ways.length, passkeys };
  }

  private async linkCode(owner: LinkOwner, code?: string): Promise<void> {
    if (!owner.twoFactor) return;
    if (!code) throw new BadRequestException(fieldProblem('code', 'auth.giveCode'));
    await this.checkCode(owner.id, code, ForbiddenException);
  }

  private async linkOwner(token: string, client: string): Promise<LinkOwner> {
    takeOr429(this.invites, client);
    const owner = await this.links.owner(token);
    if (!owner) throw new NotFoundException(problem('auth.linkExpired'));
    this.invites.undo(client);
    return owner;
  }

  /**
   * Gives a new way of signing in with a one-time link and signs the person in. With two-step sign-in on it needs a code too, or the
   * link alone would open what the phone protects. Everything open before ends.
   */
  private async useAccessLink(
    { token, code, remove }: Omit<Extract<Door, { kind: 'access' }>, 'kind'>,
    way: FirstWay,
    client: string,
    proved: boolean,
  ): Promise<User> {
    const owner = await this.linkOwner(token, client);
    way.fits?.([owner.email, owner.name]);
    if (!proved) await this.linkCode(owner, code);
    const write = await way.ready();
    const user = await this.db.tx(async (q) => {
      if (!(await this.links.use(q, token))) throw new NotFoundException(problem('auth.linkExpired'));
      if (remove?.length)
        await q.query('DELETE FROM passkeys WHERE user_id = $1 AND id = ANY($2::bigint[])', [
          owner.id,
          remove,
        ]);
      await write(q, owner.id);
      await q.query('DELETE FROM sessions WHERE user_id = $1', [owner.id]);
      await q.query('DELETE FROM api_tokens WHERE user_id = $1', [owner.id]);
      const [row] = await q.query<User>(`SELECT ${FIELDS} FROM ${USERS} WHERE u.id = $1`, [owner.id]);
      return row!;
    });
    note(`${way.name} set with a one-time link, sessions and MCP tokens ended`, user.id);
    return user;
  }

  /** What an open invitation says to whoever has its link. */
  async invitation(token: string, client: string): Promise<Invitation> {
    const { email, role } = await this.openInvite(token, client);
    return { email: maskEmail(email), role };
  }

  /** An invitation still open: not used, not taken back and not expired. Anything else is unknown. */
  private async openInvite(token: string, client: string): Promise<{ email: string; role: Role }> {
    takeOr429(this.invites, client);
    const row = await this.db.one<{ email: string; role: Role }>(
      `SELECT i.email, i.role FROM invites i
       WHERE i.token_hash = $1 AND ${OPEN_INVITE}`,
      [sha(token)],
    );
    if (!row) throw new NotFoundException(problem('auth.inviteExpired'));
    this.invites.undo(client);
    return row;
  }

  /**
   * Makes the invited person's account in the household; works with sign-up closed. The link works once:
   * the row is locked and marked as used in the same transaction.
   */
  private async join(
    { token, name }: Omit<Extract<Door, { kind: 'join' }>, 'kind'>,
    way: FirstWay,
    client: string,
  ): Promise<User> {
    const { email } = await this.openInvite(token, client);
    way.fits?.([email, name]);
    takeOr429(this.invites, client);
    const write = await way.ready();
    return this.db.tx(async (q) => {
      const [invite] = await q.query<{ id: number; householdId: number; email: string; role: Role }>(
        `SELECT i.id, i.household_id AS "householdId", i.email, i.role FROM invites i
         WHERE i.token_hash = $1 AND ${OPEN_INVITE} FOR UPDATE`,
        [sha(token)],
      );
      if (!invite) throw new NotFoundException(problem('auth.inviteExpired'));
      const [created] = await q.query<{ id: number }>(
        `INSERT INTO users (email, name, household_id, role) VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING RETURNING id`,
        [invite.email, name, invite.householdId, invite.role],
      );
      if (!created) throw new ConflictException(problem('auth.accountExists'));
      await write(q, created.id);
      await q.query('UPDATE invites SET used_at = now(), used_by = $2 WHERE id = $1', [
        invite.id,
        created.id,
      ]);
      const [user] = await q.query<User>(`SELECT ${FIELDS} FROM ${USERS} WHERE u.id = $1`, [created.id]);
      note('account created from an invitation', created.id);
      return user;
    });
  }

  /** A read-only token acts with a role that only looks, so no service lets it write. */
  async userByApiToken(token: string): Promise<User | undefined> {
    const user = await this.db.one<User & { tokenScope: TokenScope }>(
      `WITH t AS (UPDATE api_tokens SET last_used_at = now() WHERE token_hash = $1 RETURNING user_id, scope)
       SELECT ${FIELDS}, t.scope AS "tokenScope" FROM t JOIN ${USERS} ON u.id = t.user_id`,
      [sha(token)],
    );
    return user && (user.tokenScope === 'read' ? { ...user, role: lookOnly(user.role) } : user);
  }

  listTokens(userId: number) {
    return this.db.query<{
      id: number;
      name: string;
      scope: TokenScope;
      createdAt: Date;
      lastUsedAt: Date | null;
    }>(
      `SELECT id, name, scope, created_at AS "createdAt", last_used_at AS "lastUsedAt"
       FROM api_tokens WHERE user_id = $1 ORDER BY id`,
      [userId],
    );
  }

  /** The plain token is returned once; only its hash is stored. It outlives the session, so its route needs a fresh proof. */
  async createToken(userId: number, name: string, scope: TokenScope) {
    const token = `openfiorino_${randomBytes(32).toString('base64url')}`;
    const row = await this.db.first<{ id: number }>(
      'INSERT INTO api_tokens (user_id, name, token_hash, scope) VALUES ($1, $2, $3, $4) RETURNING id',
      [userId, name, sha(token), scope],
    );
    note(`MCP token ${row.id} created (${scope})`, userId);
    return { id: row.id, name, scope, token };
  }

  async deleteToken(userId: number, id: number): Promise<void> {
    const gone = await this.db.query('DELETE FROM api_tokens WHERE id = $1 AND user_id = $2 RETURNING id', [
      id,
      userId,
    ]);
    if (gone.length) note(`MCP token ${id} revoked`, userId);
  }
}
