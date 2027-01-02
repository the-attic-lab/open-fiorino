import type { Queryable } from '../db/db.service.js';
import { note } from './journal.js';

/**
 * Ids of the accounts with access that run the server, locked until the end of the transaction, so two changes at
 * the same moment cannot both take the last one away. The same lock as the first account takes.
 */
export async function lockRunners(q: Queryable): Promise<number[]> {
  await q.query('SELECT pg_advisory_xact_lock(4402)');
  const rows = await q.query<{ id: number }>(
    'SELECT id FROM users WHERE server_admin AND disabled_at IS NULL ORDER BY id',
  );
  return rows.map((r) => Number(r.id));
}

/** Gives or takes the mark, with a line in the log like every change of access. */
export async function markRunner(q: Queryable, userId: number, on: boolean, by?: number): Promise<void> {
  await q.query('UPDATE users SET server_admin = $2 WHERE id = $1', [userId, on]);
  note(on ? 'administration of the server given' : 'administration of the server taken away', userId, by);
}
