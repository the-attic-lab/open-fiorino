import {
  applyDecorators,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
} from '@nestjs/common';
import { Db } from '../db/db.service.js';
import { problem, type TextKey } from '../i18n/texts.js';

/** `owner` is the administrator of the home, `importer` uploads and downloads, the others only look. */
export const ROLES = ['owner', 'importer', 'viewer', 'child'] as const;
export type Role = (typeof ROLES)[number];
export type Level = 'full' | 'balance' | 'hidden';
/** A thing is a home, a car or another possession, and a deposit a term deposit at a bank, both seen like an account. */
export type Account = 'bank' | 'broker' | 'loan' | 'thing' | 'deposit';
/** A business is seen through its bank account; without one, like an account of its owner. */
export type Kind = Account | 'business';
/**
 * What a request needs of an account: its balance, everything in it, the right to change it, to upload files to it
 * (and hide own purchases on it), or to say who sees it.
 */
export type Need = 'balance' | 'full' | 'write' | 'upload' | 'share';
/** Needs that change something: they cover every account, not only those of "whose money". */
const CHANGES: readonly Need[] = ['write', 'upload', 'share'];

/** The signed-in person as far as access goes. */
export interface Member {
  id: number;
  householdId: number;
  role: Role;
  /** "Whose money" picked on this device: a person's id, `shared`, or the whole household when absent. */
  whose?: Whose;
}

export type Whose = number | 'shared' | null;

/** Whether "whose money" keeps an account of `owner` (null: shared) in lists and sums. */
export function picked(whose: Whose | undefined, owner: number | null): boolean {
  if (whose === undefined || whose === null) return true;
  return whose === 'shared' ? owner === null : owner === whose;
}

/** Roles that may add, change and remove data by hand. */
export const WRITERS: readonly Role[] = ['owner'];
/** Roles that upload files, download data and decide on the privacy of what is theirs. */
export const IMPORTERS: readonly Role[] = ['owner', 'importer'];

/** Roles allowed on a route. Without it: everyone may read (GET), only `WRITERS` may change. */
export const Roles = (...roles: Role[]) => SetMetadata('roles', roles);
export const EVERYONE = ROLES;

export function rolesFor(method: string, declared: readonly Role[] | undefined): readonly Role[] {
  return declared ?? (method === 'GET' || method === 'HEAD' ? ROLES : WRITERS);
}

export function mayWrite(m: Member): boolean {
  return WRITERS.includes(m.role);
}

export function mayImport(m: Member): boolean {
  return IMPORTERS.includes(m.role);
}

/** The role someone acts with when they may only look, e.g. through a read-only token. */
export function lookOnly(role: Role): Role {
  return IMPORTERS.includes(role) ? 'viewer' : role;
}

/** Why a role that may not change data was refused. */
export const refusal = (role: Role) =>
  problem(role === 'importer' ? 'common.importerOnly' : 'common.viewerOnly');

/** Roles that are not children: they get the visibility table and other adults' settings. */
export const ADULTS: readonly Role[] = ['owner', 'importer', 'viewer'];

export function requireAdult(m: Member): void {
  if (!ADULTS.includes(m.role)) throw new ForbiddenException(problem('common.adultsOnly'));
}

/**
 * Routes of whoever runs the server, whatever their role in the home: only for an account with the mark, and only
 * with a session, never an MCP token. The mark gives no right in any home.
 */
export const ServerAdmins = () => applyDecorators(Roles(...EVERYONE), SetMetadata('server', true));

/** The signed-in person as far as the server goes. */
export interface Runner {
  serverAdmin: boolean;
  tokenScope?: string;
}

export function runsServer(p: Runner): boolean {
  return p.serverAdmin && p.tokenScope === undefined;
}

export function requireServerAdmin(p: Runner): void {
  if (!runsServer(p)) throw new ForbiddenException(problem('common.serverAdminsOnly'));
}

/**
 * A service method that changes data, whoever calls it: a route or an MCP tool.
 * Its first argument is the member; one whose role is not in `roles` gets 403.
 */
const Only =
  (roles: readonly Role[]): MethodDecorator =>
  (_target, _key, descriptor: PropertyDescriptor) => {
    const run = descriptor.value as (m: Member, ...rest: unknown[]) => unknown;
    descriptor.value = function (this: unknown, m: Member, ...rest: unknown[]) {
      if (!roles.includes(m.role)) return Promise.reject(new ForbiddenException(refusal(m.role)));
      return run.call(this, m, ...rest);
    };
  };

/** Changes by hand: only the administrator. */
export const Writes = () => Only(WRITERS);
/** Uploads, the own mailbox, and the privacy and tax settings of the person: also the importer. */
export const Imports = () => Only(IMPORTERS);

/**
 * Level of one account for a member; SQL `seen_accounts` mirrors it. `owner` null: shared. `chosen`: the level set for this person.
 * Own and shared accounts are whole for adults; a child sees at most the balance, hidden unless chosen.
 */
export function levelOf(m: Member, owner: number | null, chosen: Level | null): Level {
  if (owner === m.id) return 'full';
  if (m.role === 'child') return chosen === 'full' ? 'balance' : (chosen ?? 'hidden');
  if (owner === null) return 'full';
  return chosen ?? 'full';
}

/** The administrator changes every account they see in full, also of another person. */
export function canChange(m: Member, level: Level): boolean {
  return mayWrite(m) && level === 'full';
}

/** Files go to own and shared accounts; the administrator's to every account they may change. */
export function canUpload(m: Member, owner: number | null, level: Level): boolean {
  return canChange(m, level) || (mayImport(m) && (owner === null || owner === m.id));
}

/** Who sees an account is set only by its owner, of a shared one by an administrator. */
export function canShare(m: Member, owner: number | null): boolean {
  return owner === null ? mayWrite(m) : owner === m.id && mayImport(m);
}

const TABLE: Record<Account, string> = {
  bank: 'bank_accounts',
  broker: 'broker_accounts',
  loan: 'loans',
  thing: 'things',
  deposit: 'deposits',
};
const COLUMN: Record<Account, string> = {
  bank: 'bank_account_id',
  broker: 'broker_account_id',
  loan: 'loan_id',
  thing: 'thing_id',
  deposit: 'deposit_id',
};
const MISSING: Record<Kind, TextKey> = {
  bank: 'common.noAccount',
  broker: 'common.noBrokerAccount',
  loan: 'common.noLoan',
  thing: 'common.noThing',
  deposit: 'common.noDeposit',
  business: 'common.noBusiness',
};

interface Row {
  kind: Account;
  id: number;
  owner: number | null;
  chosen: Level | null;
}

/** A business of the household and the bank account marked as its own. */
export interface BusinessRow {
  id: number;
  owner: number;
  accountId: number | null;
  /** What its owner chose for new accounts; it says who sees a business without an account. */
  defaultLevel?: Level;
}

/** What one member may see and change in the household, read once per request. */
export class Scope {
  private readonly levels = new Map<
    string,
    { level: Level; own: boolean; shared: boolean; picked: boolean } & Record<
      'write' | 'upload' | 'share',
      boolean
    >
  >();

  /** Bank accounts of a business, wherever they are seen: outside the household budget for everyone. */
  private readonly businessAccounts = new Set<number>();

  constructor(
    readonly member: Member,
    private readonly rows: Row[],
    private readonly businesses: BusinessRow[] = [],
  ) {
    for (const r of rows) {
      const level = levelOf(member, r.owner, r.chosen);
      if (level !== 'hidden') {
        this.levels.set(`${r.kind}:${r.id}`, {
          level,
          write: canChange(member, level),
          upload: canUpload(member, r.owner, level),
          share: canShare(member, r.owner),
          own: r.owner === member.id,
          shared: r.owner === null,
          picked: picked(member.whose, r.owner),
        });
      }
    }
    for (const b of businesses) {
      if (b.accountId !== null) this.businessAccounts.add(b.accountId);
      const account = b.accountId === null ? null : this.levels.get(`bank:${b.accountId}`);
      const chosen = member.role === 'child' ? null : (b.defaultLevel ?? null);
      const level = b.accountId === null ? levelOf(member, b.owner, chosen) : (account?.level ?? 'hidden');
      if (level === 'hidden') continue;
      this.levels.set(`business:${b.id}`, {
        level,
        write: canChange(member, level),
        upload: false,
        share: false,
        own: b.owner === member.id,
        shared: false,
        picked: account?.picked ?? picked(member.whose, b.owner),
      });
    }
  }

  get householdId(): number {
    return this.member.householdId;
  }

  /** The same access without "whose money": for changes and for what must cover every account. */
  get whole(): Scope {
    const whose = this.member.whose;
    return whose === undefined || whose === null
      ? this
      : new Scope({ ...this.member, whose: null }, this.rows, this.businesses);
  }

  /** The same access with only the accounts the member may change, e.g. for what they are asked to fix. */
  get changeable(): Scope {
    return new Scope(
      this.member,
      this.rows.filter((r) => this.levels.get(`${r.kind}:${r.id}`)?.write),
      this.businesses.filter((b) => this.levels.get(`business:${b.id}`)?.write),
    );
  }

  /** Only the accounts that every one of `others` sees in full too, for what is said to all of them. */
  seenByAll(others: readonly Scope[]): Scope {
    const all = (kind: Kind, id: number) => [this, ...others].every((s) => s.allows(kind, id, 'full'));
    return new Scope(
      { ...this.member, whose: null },
      this.rows.filter((r) => all(r.kind, r.id)),
      this.businesses.filter((b) => all('business', b.id)),
    );
  }

  /** Whether a row stamped with a person's id (an upload, a token) is the member's own. */
  mine(userId: number | null): boolean {
    return userId === this.member.id;
  }

  /** `hidden` also for accounts of other households and ids that do not exist. */
  level(kind: Kind, id: number): Level {
    return this.levels.get(`${kind}:${id}`)?.level ?? 'hidden';
  }

  /** The level of an account the member sees at least as a balance; a hidden one answers like a missing one. */
  seen(kind: Kind, id: number): Exclude<Level, 'hidden'> {
    const level = this.level(kind, id);
    if (level === 'hidden') throw new NotFoundException(problem(MISSING[kind]));
    return level;
  }

  allows(kind: Kind, id: number, need: Need): boolean {
    const a = this.levels.get(`${kind}:${id}`);
    if (!a) return false;
    if (need === 'write' || need === 'upload' || need === 'share') return a[need];
    return need === 'balance' || a.level === 'full';
  }

  /**
   * Ids of the accounts of a kind the member may use for `need`. Reading lists and sums keeps only the
   * accounts of "whose money"; one account asked for by its id is still seen through `level` and `need`.
   */
  ids(kind: Kind, need: Need = 'full'): number[] {
    const out: number[] = [];
    for (const [key, a] of this.levels) {
      const [k, id] = key.split(':');
      if (k === kind && (CHANGES.includes(need) || a.picked) && this.allows(kind, Number(id), need))
        out.push(Number(id));
    }
    return out;
  }

  /** Bank accounts of the household budget: like `ids('bank', need)` without the accounts of a business. */
  home(need: Need = 'full'): number[] {
    return this.ids('bank', need).filter((id) => !this.businessAccounts.has(id));
  }

  /** Whether a bank account belongs to a business, so its money stays out of the household budget. */
  isBusiness(accountId: number): boolean {
    return this.businessAccounts.has(accountId);
  }

  /** Ids of the accounts of a kind the member owns alone, e.g. for a personal tax return. */
  own(kind: Kind): number[] {
    return [...this.levels]
      .filter(([key, a]) => a.own && a.picked && key.startsWith(`${kind}:`))
      .map(([key]) => Number(key.split(':')[1]));
  }

  /** Ids of the accounts of a kind that belong to the whole household, not to one person. */
  shared(kind: Kind): number[] {
    return [...this.levels]
      .filter(([key, a]) => a.shared && a.picked && key.startsWith(`${kind}:`))
      .map(([key]) => Number(key.split(':')[1]));
  }

  /**
   * Whether a file or an entry that names no account may be taken for this one: only the member's own or a shared
   * account, though an administrator may change those of other people.
   */
  likely(kind: Account, id: number): boolean {
    const a = this.levels.get(`${kind}:${id}`);
    return !!a && a.upload && (a.own || a.shared);
  }

  /** Throws unless allowed. A hidden account answers like a missing one, so its existence stays secret. */
  need(kind: Kind, id: number, need: Need): void {
    if (this.allows(kind, id, need)) return;
    const level = this.level(kind, id);
    if (CHANGES.includes(need) && level !== 'hidden') {
      const allowed = need === 'write' ? mayWrite(this.member) : mayImport(this.member);
      const why = need !== 'write' || level === 'full' ? 'common.accountOwnerOnly' : 'common.balanceOnly';
      throw new ForbiddenException(allowed ? problem(why) : refusal(this.member.role));
    }
    throw new NotFoundException(problem(MISSING[kind]));
  }

  /**
   * For one row of an account (a transaction, an operation, a loan change): it is seen only with the
   * account in full, so anything less answers `missing`. `write` then also needs the right to change it.
   */
  needRow(
    kind: Kind,
    accountId: number | undefined,
    need: 'full' | 'write' | 'upload',
    missing: TextKey,
  ): void {
    if (accountId === undefined || !this.allows(kind, accountId, 'full'))
      throw new NotFoundException(problem(missing));
    if (need !== 'full') this.need(kind, accountId, need);
  }
}

/** The one place that decides who sees what. Services ask it instead of checking an owner themselves. */
@Injectable()
export class Access {
  constructor(private readonly db: Db) {}

  async scope(m: Member): Promise<Scope> {
    const part = (kind: Account) =>
      `SELECT '${kind}' AS kind, a.id, a.user_id AS owner, l.level AS chosen FROM ${TABLE[kind]} a
       LEFT JOIN account_access l ON l.${COLUMN[kind]} = a.id AND l.user_id = $2
       WHERE a.household_id = $1`;
    const [rows, businesses] = await Promise.all([
      this.db.query<Row>(
        (['bank', 'broker', 'loan', 'thing', 'deposit'] as const).map(part).join(' UNION ALL '),
        [m.householdId, m.id],
      ),
      this.db.query<BusinessRow>(
        `SELECT b.id, b.user_id AS owner, b.account_id AS "accountId", u.default_level AS "defaultLevel"
         FROM businesses b JOIN users u ON u.id = b.user_id WHERE b.household_id = $1`,
        [m.householdId],
      ),
    ]);
    return new Scope(m, rows, businesses);
  }
}

/**
 * SQL: an envelope or jar with person column `column` (null: the whole household) is seen by member `m`.
 * A child sees only the ones made for them; everyone else sees them all.
 */
export const seesPersonal = (column: string, m: Member) =>
  m.role === 'child' ? `${column} = ${Number(m.id)}` : 'true';

/** SQL: category `id` is known to person `viewer`; one that came with somebody only once they see it in use. */
export const seesCategory = (id: string, viewer: string) => `category_seen(${id}, ${viewer}::bigint)`;

/** SQL: a regular payment without an account belongs to the whole home; a child sees only those of accounts. */
export const seesHomeBills = (m: Member) => (m.role === 'child' ? 'false' : 'true');

/** SQL: row with person column `column` belongs to person `user` alone, e.g. a reminder; nobody else sees it. */
export const personal = (column: string, user: string) => `${column} = ${user}`;

/**
 * SQL: bank transactions as person `viewer` (a column or `$n`) sees them, in place of `bank_tx` wherever
 * anything is shown or summed. Purchases hidden from the viewer come as one row per account, person who
 * hid them and month (`personalRow`), so sums still match while nothing single can be read.
 */
export const seenTx = (viewer: string) => `seen_tx(${viewer}::bigint)`;

/** SQL: text `txt` without the numbers of bank accounts hidden from person `viewer`, for text read past `seenTx`. */
export const withoutNumbers = (txt: string, viewer: string) =>
  `without_numbers(${txt}, hidden_numbers(${viewer}::bigint))`;

/** SQL: row `t` of `bank_tx` as JSON for person `viewer`, without the numbers of accounts hidden from them. */
export const txJson = (t: string, viewer: string) =>
  `to_jsonb(${t}) || tx_without_numbers(${t}, (SELECT hidden_numbers(${viewer}::bigint)))`;

/** SQL: row `t` of `seenTx` sums purchases hidden from the viewer; it has no category and cannot be changed. */
export const personalRow = (t: string) => `${t}.source = 'personal'`;

/** SQL: transaction id `tx` is hidden from person `viewer` today, so for them it does not exist. */
export const hiddenFrom = (tx: string, viewer: string) => `tx_hidden_from(${tx}, ${viewer}::bigint)`;

/** SQL: regular payment `r` was made from a purchase that person `viewer` does not see. */
export const originHidden = (r: string, viewer: string) =>
  `origin_hidden_from(${r}.tx_ids, ${r}.gone_from, ${viewer}::bigint)`;

/** SQL: person `viewer` sees none of the purchases that category rule `r` was made from. */
export const ruleHidden = (r: string, viewer: string) =>
  `rule_hidden_from(${r}.tx_ids, ${r}.gone_from, ${viewer}::bigint)`;

/** SQL: row `t` of `bank_tx` is an own transfer for person `viewer`: not when its other side is hidden from them. */
export const seenTransfer = (t: string, viewer: string) =>
  `tx_transfer_seen(${t}.transfer, ${t}.transfer_account_id, ${viewer}::bigint)`;

/** SQL: transaction id `tx` is a possible duplicate for `viewer`, not yet decided; it counts in no sum. */
export const maybeDuplicate = (tx: string, viewer: string) =>
  `${tx} = ANY (ARRAY(SELECT possible_duplicates(${viewer}::bigint)))`;

/** SQL: `seenTx` without possible duplicates, for sums of income and expenses. */
export const countedTx = (viewer: string) => `counted_tx(${viewer}::bigint)`;

/**
 * SQL: the amount of transaction `t` of `seenTx` or `countedTx` in zloty, null without a rate. The accounts in zloty are
 * found once, so only the other transactions ask for a rate.
 */
export const inPln = (t: string, viewer: string) =>
  `(CASE WHEN ${t}.account_id = ANY (ARRAY(SELECT zloty_accounts(${viewer}::bigint))) THEN ${t}.amount ELSE pln(${t}) END)`;

/** SQL: the parts `viewer` sees, without those of possible duplicates, for sums by category. */
export const countedParts = (viewer: string) => `counted_tx_parts(${viewer}::bigint)`;
