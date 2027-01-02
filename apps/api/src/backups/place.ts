import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmod, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { project } from '../common/project.js';
import { connection } from '../db/connection.js';
import { type Copy, copyOf, nameOf, type Reason, surplus } from './copies.js';

const PART = /\.part$/;

/** A copy that was not made; the message is the reason in one line. */
export class CopyFailed extends Error {}

/** The folder of copies from `BACKUP_DIR`, when it is there and the app may write in it. */
export class Place {
  private constructor(readonly dir: string) {}

  /** The place, or why there is none: in a sentence for the log, and as a word for the screen. */
  static async open(
    dir = process.env['BACKUP_DIR'],
  ): Promise<Place | { none: string; why: 'unset' | 'locked' }> {
    if (!dir?.trim()) return { none: 'BACKUP_DIR is not set', why: 'unset' };
    const path = resolve(dir);
    try {
      await mkdir(path, { recursive: true, mode: 0o700 });
      const probe = join(path, `.probe-${process.pid}.part`);
      await (await open(probe, 'w', 0o600)).close();
      await rm(probe);
    } catch (e) {
      return {
        none: `${path} cannot be written to (${(e as NodeJS.ErrnoException).code ?? 'error'})`,
        why: 'locked',
      };
    }
    // A volume made by an older Docker may be open to others.
    await chmod(path, 0o700).catch(() => undefined);
    return new Place(path);
  }

  /** Every copy in the folder with its size, the newest first. */
  async list(): Promise<(Copy & { size: number })[]> {
    const copies = (await readdir(this.dir)).flatMap((f) => copyOf(f) ?? []);
    const sized = await Promise.all(
      copies.map(async (c) => ({ ...c, size: (await stat(join(this.dir, c.name))).size })),
    );
    return sized.sort((a, b) => b.at.getTime() - a.at.getTime());
  }

  path(name: string): string {
    return join(this.dir, name);
  }

  /** Removes what a copy cut off by a stop left behind. Only at the start of the app, as a command may run beside it. */
  async tidy(): Promise<void> {
    for (const f of await readdir(this.dir)) if (PART.test(f)) await rm(join(this.dir, f), { force: true });
  }

  /**
   * Writes a copy straight from pg_dump into a file of its own, so the memory of the app does not grow with the
   * database. It gets its name only when complete; old copies go only after that.
   */
  async make(reason: Reason, kept: number, now = new Date()): Promise<Copy> {
    const name = nameOf(now, reason, project.version);
    const part = join(this.dir, `.${name}.part`);
    const file = await open(part, 'wx', 0o600);
    try {
      const dump = spawn('pg_dump', ['--format=custom', '--no-owner', '--no-acl'], {
        env: { ...process.env, ...connection() },
        stdio: ['ignore', file.fd, 'pipe'],
      });
      let said = '';
      dump.stderr!.on('data', (chunk: Buffer) => (said = (said + chunk.toString()).slice(-2000)));
      const [code] = (await once(dump, 'close').catch((e: NodeJS.ErrnoException) => {
        throw new CopyFailed(e.code === 'ENOENT' ? 'pg_dump was not found' : e.message);
      })) as [number | null];
      if (code !== 0) {
        const last = said.trim().split('\n').at(-1);
        throw new CopyFailed(last || `pg_dump ended with code ${code ?? 'none'}`);
      }
      await file.sync();
      await file.close();
    } catch (e) {
      await file.close().catch(() => undefined);
      await rm(part, { force: true });
      throw e instanceof CopyFailed ? e : new CopyFailed((e as Error).message);
    }
    await rename(part, this.path(name));
    for (const old of surplus(await this.list(), kept)) await rm(this.path(old), { force: true });
    return copyOf(name)!;
  }
}
