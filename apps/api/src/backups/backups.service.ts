import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { copiesOf, type Copies, failureOf } from '../admin/engine.js';
import { logLine } from '../common/log.js';
import { Db } from '../db/db.service.js';
import { due, keptOf } from './copies.js';
import { Place } from './place.js';

const HOUR = 60 * 60 * 1000;
/** The row of `server_facts` with the last daily copy that failed, kept over a restart. */
const FAILED = 'backup_failed';

/** The daily copy: looked for at the start and every hour, so a failed one is tried again an hour later. */
@Injectable()
export class BackupsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Backups');
  private readonly kept = keptOf(process.env['BACKUPS_KEPT']);
  private place: Place | null = null;
  private none: Copies['none'] = null;
  private timer?: NodeJS.Timeout;
  private running: Promise<void> | null = null;

  constructor(private readonly db: Db) {}

  async onApplicationBootstrap() {
    if (this.kept === 0) return this.log.log('daily copies of the database are off (BACKUPS_KEPT=0)');
    const place = await Place.open();
    // main.ts has said why there is no place.
    if (!(place instanceof Place)) {
      this.none = place.why;
      return;
    }
    this.place = place;
    void this.check();
    this.timer = setInterval(() => void this.check(), HOUR);
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  /** Makes the daily copy when it is due. A failure is only logged and kept for the page: the app works without it. */
  check(now = new Date()): Promise<void> {
    if (!this.place || this.running) return this.running ?? Promise.resolve();
    const place = this.place;
    this.running = (async () => {
      try {
        if (!due(await place.list(), now, this.kept)) return;
        this.log.log(
          logLine`daily copy of the database: ${(await place.make('daily', this.kept, now)).name}`,
        );
      } catch (e) {
        this.log.error(logLine`the daily copy of the database failed, next try in an hour: ${e}`);
        const reason = (e as Error).message.split('\n')[0]!.slice(0, 300);
        await this.db
          .query(
            `INSERT INTO server_facts VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = excluded.value`,
            [FAILED, JSON.stringify({ at: now.toISOString(), reason })],
          )
          .catch(() => undefined);
      }
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** What the page of the administrator of the server shows: no file names or paths. */
  async copies(): Promise<Copies> {
    const [list, row] = await Promise.all([
      this.place ? this.place.list().catch(() => []) : [],
      this.db.one<{ value: string }>('SELECT value FROM server_facts WHERE name = $1', [FAILED]),
    ]);
    return copiesOf(this.kept, this.none, list, failureOf(row?.value));
  }
}
