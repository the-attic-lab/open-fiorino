import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { CannotStart } from '../common/cannot-start.js';
import { databaseUrl } from './db.service.js';

/**
 * The advisory lock every running app shares and a restore takes alone. Migrations use 4400, the first sign-up
 * 4401, the mark of the server admin 4403.
 */
export const RUNNING_LOCK = 4402;
/** How the connection holding it shows in `pg_stat_activity`. */
export const RUNNING_NAME = 'openfiorino running';

/** A connection holding the shared lock, or null when a restore holds it. */
async function attempt(): Promise<pg.Client | null> {
  const client = new pg.Client({
    connectionString: databaseUrl(),
    application_name: RUNNING_NAME,
    keepAlive: true,
  });
  // Without a listener a lost connection would end the app; the `end` below deals with it.
  client.on('error', () => undefined);
  await client.connect();
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock_shared($1) AS got', [RUNNING_LOCK]);
    if ((rows[0] as { got: boolean }).got) return client;
  } catch {
    // Lost on the way: the same as not taken.
  }
  await client.end().catch(() => undefined);
  return null;
}

export interface RunningLog {
  log: (line: string) => void;
  warn: (line: string) => void;
}

/**
 * Takes the lock for as long as the process lives, and again after the connection drops. Waits `wait` ms for a
 * restore to end, then throws `CannotStart`.
 */
export async function holdWhileRunning(told: RunningLog, wait = 10_000, every = 1_000): Promise<void> {
  const until = Date.now() + wait;
  let held = await attempt();
  if (!held) told.warn('a restore of a copy is running; waiting for it to end');
  while (!held) {
    if (Date.now() >= until)
      throw new CannotStart(
        'A restore of a copy is running, so the app did not start and changed nothing. Start it again when the restore has ended.',
      );
    await sleep(every);
    held = await attempt();
  }
  keep(held, told, every);
}

function keep(client: pg.Client, told: RunningLog, every: number) {
  client.once('end', () => {
    told.warn('the connection holding the lock of the running app was lost; taking it again');
    void (async () => {
      for (;;) {
        await sleep(every);
        const again = await attempt().catch(() => null);
        if (again) {
          told.log('the lock of the running app is held again');
          return keep(again, told, every);
        }
      }
    })();
  });
}
