import type { Level, Role } from '../common/access.js';
import { tr } from '../i18n/texts.js';

export interface MemberRow {
  id: number;
  role: Role;
  disabled: boolean;
}

/** After the change, someone with access still owns the household. */
export function keepsOwner(members: MemberRow[], id: number, change: { role: Role } | 'revoke'): boolean {
  return members.some((m) => {
    if (m.id !== id) return m.role === 'owner' && !m.disabled;
    return change !== 'revoke' && change.role === 'owner' && !m.disabled;
  });
}

/**
 * Levels that may be chosen for a person on an account of `owner` (null: shared). Empty: fixed, because
 * the owner always sees their account in full and adults always see shared ones in full.
 */
export function levelChoices(person: { id: number; role: Role }, owner: number | null): Level[] {
  if (person.id === owner) return [];
  if (person.role === 'child') return ['balance', 'hidden'];
  if (owner === null) return [];
  return ['full', 'balance', 'hidden'];
}

/** The invitation link expires this many days after it was made. */
export function inviteExpiry(now: Date, days: number): Date {
  return new Date(now.getTime() + days * 86_400_000);
}

/** What happens to the household when `leaving` deletes their account. */
export type Leaving = { household: 'goes' } | { household: 'stays' } | { owner: number } | { error: string };

/**
 * The last person takes the household with them. An owner who leaves the only owner with access hands it
 * to `successor`, who must have access; nobody else gets it by default.
 */
export function onLeave(members: MemberRow[], leaving: number, successor?: number): Leaving {
  const me = members.find((m) => m.id === leaving);
  const others = members.filter((m) => m.id !== leaving);
  if (!others.length) return { household: 'goes' };
  if (me?.role !== 'owner' || others.some((m) => m.role === 'owner' && !m.disabled))
    return { household: 'stays' };
  const active = others.filter((m) => !m.disabled);
  if (!active.length)
    return {
      error: tr('household.nobodyElse'),
    };
  if (successor === undefined) return { error: tr('household.pickSuccessor') };
  if (!active.some((m) => m.id === successor)) return { error: tr('household.successorNeedsAccess') };
  return { owner: successor };
}

/** A person of the home as far as running the server goes, the oldest account first. */
export interface RunnerRow extends MemberRow {
  serverAdmin: boolean;
}

/**
 * What happens to the mark of the administrator of the server when `leaving` removes their account: nothing when
 * they have none or another account with access has it too (`others`, anywhere on the server); else it goes to the
 * oldest adult with access in the same home, or to nobody.
 */
export function serverHeir(
  home: RunnerRow[],
  leaving: number,
  others: number,
): { after: 'others' } | { after: 'home'; heir: number } | { after: 'nobody' } {
  const me = home.find((m) => m.id === leaving);
  if (!me?.serverAdmin || others > 0) return { after: 'others' };
  const heir = home.find((m) => m.id !== leaving && !m.disabled && m.role !== 'child');
  return heir ? { after: 'home', heir: heir.id } : { after: 'nobody' };
}

/** `person` is the only account with access and the mark, so withdrawing their access would leave the server without one. */
export const lastRunner = (runners: number[], person: number) =>
  runners.length === 1 && runners[0] === person;
