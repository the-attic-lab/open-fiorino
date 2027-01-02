import { Injectable } from '@nestjs/common';
import type { Role } from '../common/access.js';
import { Db } from '../db/db.service.js';
import { AccessLinks } from './access-links.js';
import { AuthService } from './auth.service.js';
import { note } from './journal.js';
import { markRunner } from './server-admin.js';
import { isCutOff, Ways, waysOf } from './ways.js';

export interface Account {
  id: number;
  email: string;
  name: string;
  householdId: number;
  household: string;
  role: Role;
  twoFactor: boolean;
  /** Ways of signing in the account has, also those the server has switched off. */
  ways: string[];
  /** It has some, and none of them is on. */
  cutOff: boolean;
  /** Access was withdrawn in the home. */
  disabled: boolean;
  /** Of the sessions still open. */
  lastUsedAt: Date | null;
  /** Runs the server, apart from the role in the home. */
  serverAdmin: boolean;
}

/**
 * What the administrator of the server does from the command line (`src/cli`). No route leads here: whoever may run
 * the command has the whole database anyway.
 */
@Injectable()
export class Administration {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
    private readonly links: AccessLinks,
    private readonly ways: Ways,
  ) {}

  async accounts(): Promise<Account[]> {
    const rows = await this.db.query<Omit<Account, 'cutOff'>>(
      `SELECT u.id, u.email, u.name, h.id AS "householdId", h.name AS household, u.role,
              u.totp_secret IS NOT NULL AS "twoFactor", ${waysOf()} AS ways, u.disabled_at IS NOT NULL AS disabled,
              u.server_admin AS "serverAdmin", (SELECT max(s.used_at) FROM sessions s WHERE s.user_id = u.id) AS "lastUsedAt"
       FROM users u JOIN households h ON h.id = u.household_id ORDER BY u.id`,
    );
    const on = this.ways.offered().map((w) => w.name);
    return rows.map((r) => ({ ...r, cutOff: isCutOff(r.ways, on) }));
  }

  /** A link that lets the person in once to set a password. */
  async link(userId: number): Promise<{ url: string; expiresAt: Date }> {
    const link = await this.links.make(userId);
    note('one-time link made by the administrator of the server', userId);
    return link;
  }

  /** An account with a home of its own and no password yet; null when the e-mail is taken. SIGNUP does not matter. */
  async addAccount(email: string, name: string): Promise<number | null> {
    const row = await this.db.tx(async (q) => {
      const [taken] = await q.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [email]);
      if (taken) return null;
      const [made] = await q.query<{ id: number }>(
        `WITH h AS (INSERT INTO households DEFAULT VALUES RETURNING id)
         INSERT INTO users (email, name, household_id, role) SELECT $1, $2, h.id, 'owner' FROM h RETURNING id`,
        [email, name],
      );
      return made!;
    });
    if (row) note('account added by the administrator of the server', row.id);
    return row && row.id;
  }

  /** Gives or takes the mark of the administrator of the server; the command has checked the person. */
  async runsServer(userId: number, on: boolean): Promise<void> {
    await this.db.tx((q) => markRunner(q, userId, on));
  }

  async turnOffTwoFactor(userId: number): Promise<void> {
    await this.auth.removeTwoFactor(userId);
    note('two-step sign-in turned off by the administrator of the server', userId);
  }
}
