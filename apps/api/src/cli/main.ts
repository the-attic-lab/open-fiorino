import 'reflect-metadata';
import { createInterface } from 'node:readline/promises';
import { ConsoleLogger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module.js';
import { DbModule } from '../db/db.module.js';
import { difference } from '../db/migrate.js';
import { accounts, addAccount, admin, link, twoFactorOff } from './accounts.js';
import { backup, backups, migrateCommand, restore } from './backup.js';
import { CliError, type Io } from './command.js';
import { run } from './run.js';
import { version } from './version.js';

/** Only what a command needs: nothing here fetches prices, reads mail or counts anything in the background. */
@Module({ imports: [DbModule, AuthModule] })
class CliModule {}

/** The log of the app without the start of Nest, on standard error. */
class Log extends ConsoleLogger {
  protected override printMessages(
    ...[messages, context, level, , ...rest]: Parameters<ConsoleLogger['printMessages']>
  ) {
    if (context && /^(NestFactory|InstanceLoader|Router|RoutesResolver)/.test(context)) return;
    super.printMessages(messages, context, level, 'stderr', ...rest);
  }
}

/** Commands change nothing in the shape of the database, so it must be the one this version knows. */
async function open() {
  const { missing, unknown } = await difference();
  if (missing.length)
    throw new CliError('The database is of an older version. Start the app once to bring it up to date.');
  if (unknown.length)
    throw new CliError('The database is of a newer version of the app. Use the command of that version.');
  return NestFactory.createApplicationContext(CliModule, { logger: new Log() });
}

const io: Io = {
  out: (text) => void process.stdout.write(`${text}\n`),
  err: (text) => void process.stderr.write(`${text}\n`),
  ask: process.stdin.isTTY
    ? async (question) => {
        const line = createInterface({ input: process.stdin, output: process.stderr });
        const answer = await line.question(`${question} [y/N] `);
        line.close();
        return /^y(es)?$/i.test(answer.trim());
      }
    : null,
};

process.exitCode = await run(
  [accounts, link, addAccount, admin, twoFactorOff, backup, backups, restore, migrateCommand, version],
  process.argv.slice(2),
  io,
  open,
);
