import type { Copy } from '../backups/copies.js';

/** A daily copy that was not made: when, and the reason in one line. */
export interface Failure {
  at: string;
  reason: string;
}

/** What the page says about copies of the database. */
export interface Copies {
  /** How many daily copies stay; 0: none are made. */
  kept: number;
  /** Why there is no place for them; null when there is one. */
  none: 'unset' | 'locked' | null;
  newest: (Pick<Copy, 'reason' | 'version'> & { at: string; size: number }) | null;
  failed: Failure | null;
  /** A copy failed after the newest good one, so the data has no fresh copy. */
  warning: boolean;
}

/** The newest copy and the last failure; a failure counts until a later copy works. */
export function copiesOf(
  kept: number,
  none: Copies['none'],
  copies: (Copy & { size: number })[],
  failed: Failure | null,
): Copies {
  const [top] = [...copies].sort((a, b) => b.at.getTime() - a.at.getTime());
  const newest = top
    ? { at: top.at.toISOString(), size: top.size, reason: top.reason, version: top.version }
    : null;
  // Names of copies hold whole seconds, so a copy in the same second as a failure counts as the later one.
  const second = (t: number) => Math.floor(t / 1000);
  const warning = !!failed && (!top || second(new Date(failed.at).getTime()) > second(top.at.getTime()));
  return { kept, none, newest, failed, warning };
}

/** The last failure as saved, or null for anything unreadable. */
export function failureOf(value: string | undefined): Failure | null {
  if (!value) return null;
  try {
    const { at, reason } = JSON.parse(value) as Partial<Failure>;
    return typeof at === 'string' && typeof reason === 'string' && !Number.isNaN(Date.parse(at))
      ? { at, reason }
      : null;
  } catch {
    return null;
  }
}

/** Things that wait for whoever runs the server: the number by their entry in the menu. */
export const waitingOf = (copies: Pick<Copies, 'warning'>) => (copies.warning ? 1 : 0);
