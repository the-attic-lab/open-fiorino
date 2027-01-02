import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { note } from '../auth/journal.js';
import { lockRunners, markRunner } from '../auth/server-admin.js';
import { AuthService, type User } from '../auth/auth.service.js';
import { INVITE_DAYS, sha } from '../auth/tokens.js';
import {
  Access,
  type Account,
  Imports,
  type Level,
  levelOf,
  type Member,
  requireAdult,
  type Role,
  ROLES,
  seesPersonal,
  type Whose,
  Writes,
} from '../common/access.js';
import { Db } from '../db/db.service.js';
import { inviteExpiry, keepsOwner, lastRunner, levelChoices, type RunnerRow } from './engine.js';
import { problem, says } from '../i18n/texts.js';

const LEVELS = ['full', 'balance', 'hidden'] as const;
const KINDS = ['bank', 'broker', 'loan', 'thing', 'deposit'] as const;

export const NewInvite = z.object({
  email: z.email(says('household.validEmail')).max(200),
  role: z.enum(['owner', 'importer', 'viewer', 'child'], says('household.pickRole')),
});
export type NewInvite = z.infer<typeof NewInvite>;
export const RoleChange = z.object({
  role: z.enum(ROLES, says('household.pickRole')),
});
export const Visibility = z.object({
  kind: z.enum(KINDS),
  id: z.number().int().positive(),
  userId: z.number().int().positive(),
  level: z.enum(LEVELS, says('household.pickLevel')),
});
export type Visibility = z.infer<typeof Visibility>;
export const Defaults = z.object({ defaultLevel: z.enum(LEVELS, says('household.pickDefaultLevel')) });
export const WhoseBody = z.object({
  whose: z.union([z.literal('all'), z.literal('shared'), z.number().int().positive()]),
});

export interface Person {
  id: number;
  name: string;
  email: string;
  role: Role;
  disabled: boolean;
  you: boolean;
  /** Position in the household, which picks the person's colour. */
  tone: number;
}

interface AccountRow {
  kind: Account;
  id: number;
  name: string;
  owner: number | null;
  balance: number | null;
  currency: string | null;
}

const NAMES: Record<Account, string> = {
  bank: `SELECT 'bank' AS kind, a.id, a.name, a.user_id AS owner, CASE WHEN a.balance IS NULL THEN NULL
           ELSE a.balance + coalesce((SELECT sum(t.amount) FROM bank_tx t
             WHERE t.account_id = a.id AND t.date > a.balance_date), 0) END AS balance, a.currency
         FROM bank_accounts a WHERE a.household_id = $1`,
  broker: `SELECT 'broker', a.id, a.name, a.user_id, NULL, a.currency FROM broker_accounts a WHERE a.household_id = $1`,
  loan: `SELECT 'loan', a.id, a.name, a.user_id, NULL, NULL FROM loans a WHERE a.household_id = $1`,
  thing: `SELECT 'thing', a.id, a.name, a.user_id, NULL, NULL FROM things a WHERE a.household_id = $1`,
  deposit: `SELECT 'deposit', a.id, a.bank, a.user_id, NULL, a.currency FROM deposits a WHERE a.household_id = $1`,
};
const COLUMN: Record<Account, string> = {
  bank: 'bank_account_id',
  broker: 'broker_account_id',
  loan: 'loan_id',
  thing: 'thing_id',
  deposit: 'deposit_id',
};
const TABLE: Record<Account, string> = {
  bank: 'bank_accounts',
  broker: 'broker_accounts',
  loan: 'loans',
  thing: 'things',
  deposit: 'deposits',
};

@Injectable()
export class HouseholdService {
  constructor(
    private readonly db: Db,
    private readonly access: Access,
    private readonly auth: AuthService,
  ) {}

  /** People of the household, the open invitations for its owner, and the person's own default. */
  async overview(user: User) {
    const [people, me] = await Promise.all([
      this.people(user),
      this.db.one<{ defaultLevel: Level }>(
        'SELECT default_level AS "defaultLevel" FROM users WHERE id = $1',
        [user.id],
      ),
    ]);
    const invites =
      user.role === 'owner'
        ? await this.db.query<{ id: number; email: string; role: Role; expiresAt: Date }>(
            `SELECT id, email, role, expires_at AS "expiresAt" FROM invites
             WHERE household_id = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
             ORDER BY id`,
            [user.householdId],
          )
        : [];
    return {
      household: user.household,
      people,
      invites,
      defaultLevel: me?.defaultLevel ?? 'full',
      whose: user.whose ?? null,
    };
  }

  async people(user: Member): Promise<Person[]> {
    const rows = await this.db.query<Omit<Person, 'you' | 'tone'>>(
      `SELECT id, name, email, role, disabled_at IS NOT NULL AS disabled FROM users
       WHERE household_id = $1 ORDER BY id`,
      [user.householdId],
    );
    return rows.map((r, i) => ({ ...r, you: r.id === user.id, tone: i }));
  }

  /** The plain token is returned once, inside the link; only its hash is stored. */
  @Writes()
  async invite(user: User, b: NewInvite): Promise<{ id: number; token: string; expiresAt: Date }> {
    // Nothing is said of an account in another home: whoever invites has no business knowing of it.
    const here = await this.db.one(
      'SELECT 1 FROM users WHERE lower(email) = lower($1) AND household_id = $2',
      [b.email, user.householdId],
    );
    if (here) throw new ConflictException(problem('household.livesHere'));
    const token = randomBytes(24).toString('base64url');
    const expiresAt = inviteExpiry(new Date(), INVITE_DAYS);
    const row = await this.db.first<{ id: number }>(
      `INSERT INTO invites (household_id, token_hash, email, role, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [user.householdId, sha(token), b.email, b.role, user.id, expiresAt],
    );
    return { id: row.id, token, expiresAt };
  }

  @Writes()
  async revokeInvite(user: User, id: number): Promise<void> {
    const row = await this.db.one(
      `UPDATE invites SET revoked_at = now() WHERE id = $1 AND household_id = $2 AND used_at IS NULL
       AND revoked_at IS NULL RETURNING id`,
      [id, user.householdId],
    );
    if (!row) throw new NotFoundException(problem('household.noInvite'));
  }

  /**
   * A new role works on the next request of every device, because the role is read each time. A child
   * grows up only with the owner's password; their levels then become the owners' defaults (a trigger).
   */
  @Writes()
  async setRole(user: User, id: number, role: Role, session: string | undefined): Promise<void> {
    const person = await this.db.one<{ role: Role }>(
      'SELECT role FROM users WHERE id = $1 AND household_id = $2',
      [id, user.householdId],
    );
    if (!person) throw new NotFoundException(problem('common.noPerson'));
    // A child who grows up sees much more at once, so somebody at an open computer must not do it.
    if (person.role === 'child' && role !== 'child') await this.auth.requireConfirmed(session);
    await this.db.tx(async (q) => {
      const members = await this.lockMembers(q, user.householdId);
      const now = members.find((m) => m.id === id);
      if (!now) throw new NotFoundException(problem('common.noPerson'));
      if (now.role !== person.role) throw new ConflictException(problem('household.roleJustChanged'));
      if (!keepsOwner(members, id, { role })) throw new ConflictException(problem('household.ownerNeeded'));
      if (role === 'child' && now.serverAdmin) {
        if (lastRunner(await lockRunners(q), id))
          throw new ConflictException(problem('household.lastServerAdminChild'));
        await markRunner(q, id, false, user.id);
      }
      await q.query('UPDATE users SET role = $2 WHERE id = $1', [id, role]);
    });
    note(`role changed from ${person.role} to ${role}`, id, user.id);
  }

  /** Ends every session and token of the person at once; their data stays in the household. */
  @Writes()
  async revoke(user: User, id: number): Promise<void> {
    if (id === user.id) throw new BadRequestException(problem('household.notYourself'));
    await this.db.tx(async (q) => {
      const members = await this.lockMembers(q, user.householdId);
      if (!members.some((m) => m.id === id)) throw new NotFoundException(problem('common.noPerson'));
      if (!keepsOwner(members, id, 'revoke')) throw new ConflictException(problem('household.ownerNeeded'));
      if (lastRunner(await lockRunners(q), id))
        throw new ConflictException(problem('household.lastServerAdmin'));
      await q.query('UPDATE users SET disabled_at = coalesce(disabled_at, now()) WHERE id = $1', [id]);
      await q.query('DELETE FROM sessions WHERE user_id = $1', [id]);
      await q.query('DELETE FROM api_tokens WHERE user_id = $1', [id]);
    });
    note('access withdrawn', id, user.id);
  }

  @Writes()
  async restore(user: User, id: number): Promise<void> {
    const row = await this.db.one(
      'UPDATE users SET disabled_at = NULL WHERE id = $1 AND household_id = $2 RETURNING id',
      [id, user.householdId],
    );
    if (!row) throw new NotFoundException(problem('common.noPerson'));
    note('access given back', id, user.id);
  }

  /**
   * Who sees which account: every account the member sees, with each person's level and whether the member
   * may change it. Only the owner of an account sets it; shared ones an administrator.
   */
  async visibility(user: User) {
    requireAdult(user);
    const scope = await this.access.scope({ ...user, whose: null });
    const [people, accounts, chosen] = await Promise.all([
      this.people(user),
      this.accounts(user.householdId),
      this.chosen(user.householdId),
    ]);
    const active = people.filter((p) => !p.disabled);
    return {
      people: active,
      accounts: accounts
        .filter((a) => scope.level(a.kind, a.id) !== 'hidden')
        .map((a) => ({
          kind: a.kind,
          id: a.id,
          name: a.name,
          owner: a.owner,
          currency: a.currency,
          balance: a.balance === null ? null : Number(a.balance),
          canChange: scope.allows(a.kind, a.id, 'share'),
          levels: active.map((p) => ({
            userId: p.id,
            level: levelOf(
              { ...p, householdId: user.householdId },
              a.owner,
              chosen.get(`${a.kind}:${a.id}:${p.id}`) ?? null,
            ),
            choices: levelChoices(p, a.owner),
          })),
        })),
    };
  }

  @Imports()
  async setVisibility(user: User, b: Visibility): Promise<void> {
    const scope = await this.access.scope({ ...user, whose: null });
    scope.need(b.kind, b.id, 'share');
    const [account, person] = await Promise.all([
      this.db.first<{ owner: number | null }>(`SELECT user_id AS owner FROM ${TABLE[b.kind]} WHERE id = $1`, [
        b.id,
      ]),
      this.db.one<{ id: number; role: Role }>(
        'SELECT id, role FROM users WHERE id = $1 AND household_id = $2',
        [b.userId, user.householdId],
      ),
    ]);
    if (!person) throw new NotFoundException(problem('common.noPerson'));
    if (!levelChoices(person, account.owner).includes(b.level))
      throw new BadRequestException(problem('household.levelNotAllowed'));
    await this.db.tx(async (q) => {
      await q.query(`DELETE FROM account_access WHERE user_id = $1 AND ${COLUMN[b.kind]} = $2`, [
        b.userId,
        b.id,
      ]);
      await q.query(`INSERT INTO account_access (user_id, ${COLUMN[b.kind]}, level) VALUES ($1, $2, $3)`, [
        b.userId,
        b.id,
        b.level,
      ]);
    });
  }

  async setDefault(user: User, level: Level): Promise<void> {
    await this.db.query('UPDATE users SET default_level = $2 WHERE id = $1', [user.id, level]);
  }

  /** Only a person of the household, `shared` or everything. */
  async checkWhose(user: User, whose: 'all' | 'shared' | number): Promise<Whose> {
    if (whose === 'all') return null;
    if (whose === 'shared') return 'shared';
    const row = await this.db.one('SELECT 1 FROM users WHERE id = $1 AND household_id = $2', [
      whose,
      user.householdId,
    ]);
    if (!row) throw new NotFoundException(problem('common.noPerson'));
    return whose;
  }

  /**
   * What another person sees, for the household's owner. Only accounts the owner sees too are listed,
   * so the preview never tells what that person keeps hidden from the owner. Without a budget it lists no envelopes.
   */
  async preview(user: User, id: number) {
    const person = await this.db.one<Member & { name: string }>(
      `SELECT id, name, household_id AS "householdId", role FROM users WHERE id = $1 AND household_id = $2`,
      [id, user.householdId],
    );
    if (!person) throw new NotFoundException(problem('common.noPerson'));
    const [mine, theirs, accounts] = await Promise.all([
      this.access.scope({ ...user, whose: null }),
      this.access.scope(person),
      this.accounts(user.householdId),
    ]);
    const shown = accounts
      .filter((a) => mine.level(a.kind, a.id) !== 'hidden')
      .map((a) => ({
        kind: a.kind,
        id: a.id,
        name: a.name,
        level: theirs.level(a.kind, a.id),
        balance:
          a.balance !== null &&
          theirs.level(a.kind, a.id) !== 'hidden' &&
          mine.allows(a.kind, a.id, 'balance')
            ? Number(a.balance)
            : null,
        currency: a.currency,
      }));
    const [envelopes, jars] = await Promise.all([
      this.db.query<{ name: string }>(
        `SELECT name FROM envelopes e WHERE household_id = $1 AND ${seesPersonal('e.user_id', person)}
           AND EXISTS (SELECT 1 FROM saving_methods s WHERE s.household_id = $1 AND s.budget <> 'none')
         ORDER BY name`,
        [user.householdId],
      ),
      this.db.query<{ name: string }>(
        `SELECT name FROM jars j WHERE household_id = $1 AND ${seesPersonal('j.user_id', person)} ORDER BY name`,
        [user.householdId],
      ),
    ]);
    return {
      person: { id: person.id, name: person.name, role: person.role },
      total: shown.reduce((s, a) => s + (a.currency === 'PLN' && a.balance !== null ? a.balance : 0), 0),
      accounts: shown,
      envelopes: envelopes.map((e) => e.name),
      jars: jars.map((j) => j.name),
    };
  }

  private async lockMembers(q: Pick<Db, 'query'>, householdId: number): Promise<RunnerRow[]> {
    await q.query('SELECT 1 FROM households WHERE id = $1 FOR UPDATE', [householdId]);
    return q.query<RunnerRow>(
      'SELECT id, role, disabled_at IS NOT NULL AS disabled, server_admin AS "serverAdmin" FROM users WHERE household_id = $1',
      [householdId],
    );
  }

  private async accounts(householdId: number): Promise<AccountRow[]> {
    return this.db.query<AccountRow>(
      `SELECT * FROM (${KINDS.map((k) => NAMES[k]).join(' UNION ALL ')}) x ORDER BY owner NULLS FIRST, kind, name, id`,
      [householdId],
    );
  }

  private async chosen(householdId: number): Promise<Map<string, Level>> {
    const rows = await this.db.query<{ kind: Account; id: number; userId: number; level: Level }>(
      `SELECT CASE WHEN l.bank_account_id IS NOT NULL THEN 'bank' WHEN l.broker_account_id IS NOT NULL
                   THEN 'broker' WHEN l.loan_id IS NOT NULL THEN 'loan' WHEN l.thing_id IS NOT NULL THEN 'thing'
                   ELSE 'deposit' END AS kind,
              coalesce(l.bank_account_id, l.broker_account_id, l.loan_id, l.thing_id, l.deposit_id) AS id, l.user_id AS "userId", l.level
       FROM account_access l JOIN users u ON u.id = l.user_id WHERE u.household_id = $1`,
      [householdId],
    );
    return new Map(rows.map((r) => [`${r.kind}:${r.id}:${r.userId}`, r.level]));
  }
}
