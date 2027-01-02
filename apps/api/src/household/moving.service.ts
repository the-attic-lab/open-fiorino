import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '../auth/auth.service.js';
import { note } from '../auth/journal.js';
import { sha } from '../auth/tokens.js';
import { startingNames } from '../bank/engine.js';
import { detectTransfers } from '../bank/transfers.js';
import type { Role } from '../common/access.js';
import { Db, type Queryable } from '../db/db.service.js';
import { problem } from '../i18n/texts.js';
import { type MemberRow, onLeave } from './engine.js';

/** What the page of an invitation tells a signed-in person before they decide. */
export interface Moving {
  role: Role;
  /** How many of each go with the person, hidden from the people of the new home. */
  goes: { accounts: number; loans: number; things: number; deposits: number; businesses: number };
  /** The person lives alone, so the old home goes away with what is only of the home. */
  alone: boolean;
  /** How many of what belongs to the old home, and not to the person, there is. */
  stays: { envelopes: number; jars: number; bills: number; rules: number };
}

interface Invite {
  id: number;
  householdId: number;
  role: Role;
}

const TABLES = ['bank_accounts', 'broker_accounts', 'loans', 'things', 'deposits'] as const;

/** Moves a person who already has an account to the home that invited them, with what is theirs. */
@Injectable()
export class MovingService {
  constructor(private readonly db: Db) {}

  async look(user: User, token: string): Promise<Moving> {
    const invite = await this.invite(this.db, user, token);
    const alone = this.leaving(await this.members(this.db, user), user.id);
    const mine = `(user_id = $1 OR $3 AND user_id IS NULL)`;
    const n = await this.db.first<Moving['goes'] & Moving['stays']>(
      `SELECT (SELECT count(*) FROM bank_accounts WHERE household_id = $2 AND ${mine})
            + (SELECT count(*) FROM broker_accounts WHERE household_id = $2 AND ${mine}) AS accounts,
              (SELECT count(*) FROM loans WHERE household_id = $2 AND ${mine}) AS loans,
              (SELECT count(*) FROM things WHERE household_id = $2 AND ${mine}) AS things,
              (SELECT count(*) FROM deposits WHERE household_id = $2 AND ${mine}) AS deposits,
              (SELECT count(*) FROM businesses WHERE household_id = $2 AND user_id = $1) AS businesses,
              (SELECT count(*) FROM envelopes WHERE household_id = $2) AS envelopes,
              (SELECT count(*) FROM jars WHERE household_id = $2) AS jars,
              (SELECT count(*) FROM bills WHERE household_id = $2 AND account_id IS NULL AND status = 'active') AS bills,
              (SELECT count(*) FROM category_rules WHERE household_id = $2 AND cardinality(tx_ids) > 0) AS rules`,
      [user.id, user.householdId, alone],
    );
    const { accounts, loans, things, deposits, businesses, ...stays } = n;
    return { role: invite.role, goes: { accounts, loans, things, deposits, businesses }, alone, stays };
  }

  async refuse(user: User, token: string): Promise<void> {
    const { id } = await this.invite(this.db, user, token);
    await this.db.query('UPDATE invites SET revoked_at = now() WHERE id = $1 AND used_at IS NULL', [id]);
  }

  /** Everything or nothing: until this ends well, neither home sees anything of the other. */
  async accept(user: User, token: string): Promise<void> {
    const { role } = await this.invite(this.db, user, token);
    if (role === 'child' && user.serverAdmin)
      throw new ConflictException(problem('household.serverAdminNotChild'));
    await this.db.tx(async (q) => {
      const invite = await this.invite(q, user, token, true);
      const [from, to] = [user.householdId, invite.householdId];
      await q.query('SELECT 1 FROM households WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE', [
        [from, to],
      ]);
      const alone = this.leaving(await this.members(q, user), user.id);
      await this.move(q, user.id, from, to, alone, invite.role);
      await q.query('UPDATE invites SET used_at = now(), used_by = $2 WHERE id = $1', [invite.id, user.id]);
      if (alone) await q.query('DELETE FROM households WHERE id = $1', [from]);
      else await detectTransfers(q, from, true);
      await detectTransfers(q, to, true);
    });
    note('moved to another home by an invitation', user.id);
  }

  private members(q: Queryable, user: User) {
    return q.query<MemberRow>(
      'SELECT id, role, disabled_at IS NOT NULL AS disabled FROM users WHERE household_id = $1',
      [user.householdId],
    );
  }

  /** Whether the old home goes away; refused when it would be left without an administrator. */
  private leaving(members: MemberRow[], id: number): boolean {
    const next = onLeave(members, id);
    if (!('household' in next)) throw new ConflictException(problem('household.leaveOwner'));
    return next.household === 'goes';
  }

  /** The invitation, if it is open and for this very person. */
  private async invite(q: Queryable, user: User, token: string, lock = false): Promise<Invite> {
    const [row] = await q.query<Invite & { email: string }>(
      `SELECT id, household_id AS "householdId", role, email FROM invites
       WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
       ${lock ? 'FOR UPDATE' : ''}`,
      [sha(token)],
    );
    if (!row) throw new NotFoundException(problem('auth.inviteExpired'));
    if (row.email.toLowerCase() !== user.email.toLowerCase())
      throw new ForbiddenException(problem('household.inviteForOther'));
    if (row.householdId === user.householdId) throw new ConflictException(problem('household.alreadyHere'));
    return row;
  }

  /** Accounts, loans, things, businesses and their history go to home `to`; what is only of home `from` does not. */
  private async move(q: Queryable, me: number, from: number, to: number, alone: boolean, role: Role) {
    const taken: Record<string, number[]> = {};
    for (const table of TABLES) {
      const rows = await q.query<{ id: number }>(
        `SELECT id FROM ${table} WHERE household_id = $1 AND (user_id = $2 OR $3 AND user_id IS NULL)`,
        [from, me, alone],
      );
      taken[table] = rows.map((r) => r.id);
    }
    const {
      bank_accounts: bank,
      broker_accounts: broker,
      loans,
      things,
      deposits,
    } = taken as Record<string, number[]>;
    const [twice] = await q.query(
      `SELECT 1 FROM bank_accounts WHERE id = ANY($1::bigint[]) AND number <> '' GROUP BY number HAVING count(*) > 1
       UNION ALL
       SELECT 1 FROM broker_accounts WHERE id = ANY($2::bigint[]) GROUP BY broker, number HAVING count(*) > 1`,
      [bank, broker],
    );
    if (twice) throw new ConflictException(problem('household.sameAccountTwice'));

    await this.categories(q, me, from, to, bank!);
    // Links between what goes and what stays.
    await q.query(
      `UPDATE bank_tx SET transfer_account_id = NULL, transfer_alone = false WHERE transfer_account_id IS NOT NULL
         AND account_id IN (SELECT id FROM bank_accounts WHERE household_id = $1)
         AND (account_id = ANY($2::bigint[])) <> (transfer_account_id = ANY($2::bigint[]))`,
      [from, bank],
    );
    await q.query(
      `UPDATE bank_tx t SET transfer_tx_id = NULL FROM bank_tx o
       WHERE o.id = t.transfer_tx_id AND t.account_id IN (SELECT id FROM bank_accounts WHERE household_id = $1)
         AND (t.account_id = ANY($2::bigint[])) <> (o.account_id = ANY($2::bigint[]))`,
      [from, bank],
    );
    await q.query(
      `UPDATE loan_payments p SET tx_id = NULL FROM bank_tx t, loans l
       WHERE t.id = p.tx_id AND l.id = p.loan_id AND l.household_id = $1
         AND (l.id = ANY($3::bigint[])) <> (t.account_id = ANY($2::bigint[]))`,
      [from, bank, loans],
    );
    await q.query(
      `UPDATE loans SET account_id = CASE WHEN (id = ANY($3::bigint[])) = (account_id = ANY($2::bigint[])) THEN account_id END,
         payer_id = CASE WHEN (id = ANY($3::bigint[])) = (payer_id = $4) THEN payer_id END,
         payer_joint = payer_joint AND NOT id = ANY($3::bigint[])
       WHERE household_id = $1`,
      [from, bank, loans, me],
    );
    await q.query(
      `UPDATE things SET loan_id = NULL
       WHERE household_id = $1 AND loan_id IS NOT NULL AND (id = ANY($2::bigint[])) <> (loan_id = ANY($3::bigint[]))`,
      [from, things, loans],
    );
    await q.query(
      `UPDATE deposits d SET
         start_tx_id = CASE WHEN (d.id = ANY($2::bigint[])) = (t.account_id = ANY($3::bigint[])) THEN d.start_tx_id END
       FROM bank_tx t WHERE t.id = d.start_tx_id AND d.household_id = $1`,
      [from, deposits, bank],
    );
    await q.query(
      `UPDATE deposits d SET
         end_tx_id = CASE WHEN (d.id = ANY($2::bigint[])) = (t.account_id = ANY($3::bigint[])) THEN d.end_tx_id END
       FROM bank_tx t WHERE t.id = d.end_tx_id AND d.household_id = $1`,
      [from, deposits, bank],
    );
    await q.query(
      `UPDATE deposits SET renewed_from = NULL WHERE household_id = $1 AND renewed_from IS NOT NULL
         AND (id = ANY($2::bigint[])) <> (renewed_from = ANY($2::bigint[]))`,
      [from, deposits],
    );
    await q.query(
      `UPDATE businesses SET account_id = NULL
       WHERE household_id = $1 AND (user_id = $3) <> (account_id = ANY($2::bigint[]))`,
      [from, bank, me],
    );

    // Uploads first: a transaction goes away with its upload.
    await q.query(
      `UPDATE imports SET household_id = $2, user_id = CASE WHEN user_id = $3 OR $6 THEN $3 END
       WHERE household_id = $1 AND (bank_account_id = ANY($4::bigint[]) OR broker_account_id = ANY($5::bigint[])
         OR user_id = $3 AND bank_account_id IS NULL AND broker_account_id IS NULL
         OR id IN (SELECT import_id FROM bank_tx WHERE account_id = ANY($4::bigint[])))`,
      [from, to, me, bank, broker, alone],
    );
    await q.query(
      'UPDATE bills SET household_id = $2 WHERE household_id = $1 AND account_id = ANY($3::bigint[])',
      [from, to, bank],
    );
    // What the person told about their shares, but not about one somebody in the new home has too: they would see it.
    await q.query(
      `INSERT INTO instrument_notes (household_id, instrument_id, asset_class, region, name, source_id)
       SELECT $2, instrument_id, asset_class, region, name, source_id FROM instrument_notes
       WHERE household_id = $1
         AND instrument_id IN (SELECT instrument_id FROM broker_ops WHERE account_id = ANY($3::bigint[]))
         AND instrument_id NOT IN (SELECT o.instrument_id FROM broker_ops o JOIN broker_accounts a ON a.id = o.account_id
                                   WHERE a.household_id = $2 AND o.instrument_id IS NOT NULL)
       ON CONFLICT DO NOTHING`,
      [from, to, broker],
    );
    await q.query(
      `INSERT INTO typed_prices SELECT $2, instrument_id, date, price, currency FROM typed_prices
       WHERE household_id = $1
         AND instrument_id IN (SELECT instrument_id FROM broker_ops WHERE account_id = ANY($3::bigint[]))
         AND instrument_id NOT IN (SELECT o.instrument_id FROM broker_ops o JOIN broker_accounts a ON a.id = o.account_id
                                   WHERE a.household_id = $2 AND o.instrument_id IS NOT NULL)
       ON CONFLICT DO NOTHING`,
      [from, to, broker],
    );
    for (const table of TABLES)
      await q.query(`UPDATE ${table} SET household_id = $1, user_id = $2 WHERE id = ANY($3::bigint[])`, [
        to,
        me,
        taken[table],
      ]);
    await q.query('UPDATE businesses SET household_id = $2 WHERE household_id = $1 AND user_id = $3', [
      from,
      to,
      me,
    ]);
    for (const table of ['badge_awards', 'badge_months', 'badge_deeds'])
      await q.query(`UPDATE ${table} SET household_id = $2 WHERE household_id = $1 AND user_id = $3`, [
        from,
        to,
        me,
      ]);

    // What tied the person to the people of the old home, as when an account is deleted.
    // Purchases they hid on an account that stays keep hidden from the others.
    await q.query(
      `DELETE FROM tx_hidden WHERE user_id = $1
         OR tx_id IN (SELECT id FROM bank_tx WHERE account_id = ANY($2::bigint[]))`,
      [me, bank],
    );
    await q.query('DELETE FROM removed_things WHERE user_id = $1', [me]);
    await q.query('DELETE FROM request_answers WHERE user_id = $1', [me]);
    await q.query('UPDATE envelopes SET user_id = NULL WHERE user_id = $1', [me]);
    await q.query(
      `UPDATE jars SET user_id = nullif(user_id, $1), created_by = nullif(created_by, $1)
       WHERE user_id = $1 OR created_by = $1`,
      [me],
    );
    await q.query('UPDATE jar_deposits SET user_id = NULL WHERE user_id = $1', [me]);
    await q.query('UPDATE imports SET user_id = NULL WHERE user_id = $1 AND household_id = $2', [me, from]);
    await q.query(
      'UPDATE invites SET revoked_at = now() WHERE created_by = $1 AND used_at IS NULL AND revoked_at IS NULL',
      [me],
    );
    await q.query('UPDATE sessions SET whose = NULL WHERE user_id = $1 OR whose = $1::text', [me]);

    // Hidden from everyone in the new home, also from those who come later, until the person shows it.
    await q.query(`UPDATE users SET household_id = $2, role = $3, default_level = 'hidden' WHERE id = $1`, [
      me,
      to,
      role,
    ]);
    await q.query(
      `DELETE FROM account_access WHERE bank_account_id = ANY($1::bigint[]) OR broker_account_id = ANY($2::bigint[])
         OR loan_id = ANY($3::bigint[]) OR thing_id = ANY($4::bigint[]) OR deposit_id = ANY($5::bigint[])`,
      [bank, broker, loans, things, deposits],
    );
    await q.query('SELECT give_default_levels(id) FROM users WHERE household_id = $1 AND id = $2', [to, me]);
    await q.query(
      `INSERT INTO account_access (user_id, bank_account_id, broker_account_id, loan_id, thing_id, deposit_id, level)
       SELECT u.id, x.bank, x.broker, x.loan, x.thing, x.deposit, 'hidden' FROM users u CROSS JOIN (
         SELECT id AS bank, NULL::bigint AS broker, NULL::bigint AS loan, NULL::bigint AS thing, NULL::bigint AS deposit
           FROM unnest($3::bigint[]) AS id
         UNION ALL SELECT NULL, id, NULL, NULL, NULL FROM unnest($4::bigint[]) AS id
         UNION ALL SELECT NULL, NULL, id, NULL, NULL FROM unnest($5::bigint[]) AS id
         UNION ALL SELECT NULL, NULL, NULL, id, NULL FROM unnest($6::bigint[]) AS id
         UNION ALL SELECT NULL, NULL, NULL, NULL, id FROM unnest($7::bigint[]) AS id) x
       WHERE u.household_id = $1 AND u.id <> $2 AND u.role <> 'child'`,
      [to, me, bank, broker, loans, things, deposits],
    );
    await q.query('UPDATE households SET badges_at = NULL WHERE id = ANY($1::bigint[])', [[from, to]]);
  }

  /**
   * Transactions keep their categories: those of the new home with the same name, others as categories only the
   * person knows of. They no longer follow rules, or the rules of the new home would sort them again.
   */
  private async categories(q: Queryable, me: number, from: number, to: number, bank: number[]) {
    const used = await q.query<{ id: number; name: string }>(
      `SELECT c.id, c.name FROM categories c WHERE c.household_id = $1 AND (
         c.id IN (SELECT category_id FROM bank_tx WHERE account_id = ANY($2::bigint[]))
         OR c.id IN (SELECT s.category_id FROM bank_tx_splits s JOIN bank_tx t ON t.id = s.tx_id
                     WHERE t.account_id = ANY($2::bigint[]))
         OR c.id IN (SELECT category_id FROM bills WHERE account_id = ANY($2::bigint[])))`,
      [from, bank],
    );
    await q.query('DELETE FROM hide_rules WHERE user_id = $1', [me]);
    await q.query(
      `UPDATE bank_tx SET category_by = 'user', chosen_at = NULL WHERE account_id = ANY($1::bigint[]) AND category_by IS NOT NULL`,
      [bank],
    );
    if (!used.length) return;
    await q.query(
      `INSERT INTO categories (household_id, name, user_id)
       SELECT $1, n, CASE WHEN n = ANY($3::text[]) THEN NULL ELSE $4::bigint END FROM unnest($2::text[]) AS n
       ON CONFLICT DO NOTHING`,
      [to, used.map((c) => c.name), startingNames(), me],
    );
    const map = `(SELECT o.id AS old, n.id AS new FROM categories o JOIN categories n ON n.name = o.name AND n.household_id = $2
                  WHERE o.household_id = $1) m`;
    await q.query(
      `INSERT INTO category_kinds (category_id, kind)
       SELECT m.new, k.kind FROM category_kinds k JOIN ${map} ON m.old = k.category_id
       JOIN categories c ON c.id = m.new AND c.user_id = $3 ON CONFLICT DO NOTHING`,
      [from, to, me],
    );
    await q.query(
      `UPDATE bank_tx_splits s SET category_id = m.new FROM bank_tx t, ${map}
       WHERE t.id = s.tx_id AND t.account_id = ANY($3::bigint[]) AND s.category_id = m.old`,
      [from, to, bank],
    );
    for (const table of ['bank_tx', 'bills'])
      await q.query(
        `UPDATE ${table} t SET category_id = m.new FROM ${map}
         WHERE t.account_id = ANY($3::bigint[]) AND t.category_id = m.old`,
        [from, to, bank],
      );
  }
}
