import type { INestApplicationContext } from '@nestjs/common';
import { type Account, Administration } from '../auth/administration.js';
import { z } from 'zod';
import { CliError, type Command, confirm, type Io, YES } from './command.js';
import { table } from './table.js';

/** The account with this e-mail, or an error that names it. */
export async function accountOf(app: INestApplicationContext, email: string): Promise<Account> {
  const found = (await app.get(Administration).accounts()).find(
    (a) => a.email.toLowerCase() === email.trim().toLowerCase(),
  );
  if (!found) throw new CliError(`There is no account with the e-mail ${email}. See: openfiorino accounts`);
  return found;
}

const when = (d: Date | null) => (d ? d.toISOString().slice(0, 16).replace('T', ' ') : 'never');

export const accounts: Command = {
  name: 'accounts',
  summary: 'Lists the accounts on this server.',
  options: { json: { type: 'boolean' } },
  help: [
    'Lists every account with its home, role, ways to sign in, two-step sign-in, access, the last use of a session',
    '(UTC) and whether it runs the server. "cut off": none of its ways is in SIGN_IN_METHODS, so nobody can sign in to it.',
    '--json gives the same for a script.',
  ],
  run: async (app, { options }, io) => {
    const list = await app.get(Administration).accounts();
    io.out(
      options['json']
        ? JSON.stringify(list, null, 2)
        : table(
            ['ID', 'E-MAIL', 'NAME', 'HOME', 'ROLE', 'SIGN-IN', 'TWO-STEP', 'ACCESS', 'LAST USED', 'SERVER'],
            list.map((a) => [
              String(a.id),
              a.email,
              a.name,
              `${a.household} (${a.householdId})`,
              a.role,
              a.ways.length ? `${a.ways.join(', ')}${a.cutOff ? ' (cut off)' : ''}` : 'none yet',
              a.twoFactor ? 'on' : 'off',
              a.disabled ? 'withdrawn' : 'yes',
              when(a.lastUsedAt),
              a.serverAdmin ? 'admin' : '',
            ]),
          ),
    );
  },
};

export const twoFactorOff: Command = {
  name: 'two-factor off',
  summary: 'Turns off two-step sign-in for someone without the phone and the backup codes.',
  takes: ['e-mail'],
  options: YES,
  help: [
    'The backup codes are deleted too. The password and open sessions stay, so the person signs in with the password',
    'alone and can turn two-step sign-in on again. --yes skips the question.',
  ],
  run: async (app, input, io) => {
    const a = await accountOf(app, input.values['e-mail']!);
    if (!a.twoFactor) throw new CliError(`Two-step sign-in of ${a.email} is off already.`);
    await confirm(io, input, `Turn off two-step sign-in of ${a.email} (person ${a.id})?`);
    await app.get(Administration).turnOffTwoFactor(a.id);
    io.out(`Two-step sign-in of ${a.email} is off.`);
  },
};

/** The link goes to standard output alone, so it can be piped; what it is good for goes beside it. */
async function printLink(app: INestApplicationContext, a: Pick<Account, 'id' | 'email'>, io: Io) {
  const { url, expiresAt } = await app.get(Administration).link(a.id);
  io.err(`Send this link only to ${a.email}. It works once, until ${when(expiresAt)} UTC:`);
  io.out(url);
}

export const link: Command = {
  name: 'link',
  summary: 'Prints a one-time link that lets a person set a new password.',
  takes: ['e-mail'],
  help: [
    'For someone who forgot the password. The link works once, for an hour, and a new one ends the earlier. With',
    'two-step sign-in on the person also needs a code. Setting the password ends all sessions and MCP tokens.',
  ],
  run: async (app, { values }, io) => {
    const a = await accountOf(app, values['e-mail']!);
    if (a.disabled)
      throw new CliError(
        `Access of ${a.email} was withdrawn. The administrator of the home gives it back on the Household screen.`,
      );
    await printLink(app, a, io);
  },
};

export const addAccount: Command = {
  name: 'add-account',
  summary: 'Makes an account with a home of its own and prints its first link.',
  takes: ['e-mail'],
  options: { name: { type: 'string' } },
  help: [
    'Works whatever SIGNUP says. The account has no password until the person opens the link and sets one; the link',
    'works for an hour, and `openfiorino link` makes another. To let someone into an existing home, invite them from it.',
  ],
  run: async (app, { values, options }, io) => {
    const email = z.email().max(200).safeParse(values['e-mail']!.trim());
    if (!email.success) throw new CliError(`${values['e-mail']} is not an e-mail address.`, 2);
    const name = String(options['name'] ?? '').trim();
    if (!name || name.length > 60) throw new CliError('Give the name of the person: --name Ola', 2);
    const id = await app.get(Administration).addAccount(email.data, name);
    if (id === null) throw new CliError(`There is already an account with the e-mail ${email.data}.`);
    await printLink(app, { id, email: email.data }, io);
  },
};

export const admin: Command = {
  name: 'admin',
  summary: 'Lets a person run the server from the app, or takes it away.',
  takes: ['e-mail'],
  options: { remove: { type: 'boolean' }, ...YES },
  help: [
    'The person gets the page Administration, apart from their role in the home; a child cannot. It gives no right in any',
    'home. --remove takes it away, --yes skips the question then. `openfiorino accounts` shows who has it.',
  ],
  run: async (app, input, io) => {
    const a = await accountOf(app, input.values['e-mail']!);
    const remove = input.options['remove'] === true;
    if (remove) {
      if (!a.serverAdmin) throw new CliError(`${a.email} does not run the server.`);
      await confirm(
        io,
        input,
        `Take the administration of the server away from ${a.email} (person ${a.id})?`,
      );
    } else {
      if (a.serverAdmin) throw new CliError(`${a.email} runs the server already.`);
      if (a.role === 'child')
        throw new CliError(`${a.email} is a child in their home, and a child cannot run the server.`);
    }
    await app.get(Administration).runsServer(a.id, !remove);
    io.out(remove ? `${a.email} no longer runs the server.` : `${a.email} runs the server now.`);
    if (remove && !(await app.get(Administration).accounts()).some((x) => x.serverAdmin && !x.disabled))
      io.err('Nobody with access runs the server now. Give it back with: openfiorino admin <e-mail>');
  },
};
