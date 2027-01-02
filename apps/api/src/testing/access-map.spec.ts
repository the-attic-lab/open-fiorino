import 'reflect-metadata';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { RequestMethod } from '@nestjs/common';
import { describe, expect, test } from 'vitest';
import { z, type ZodType } from 'zod';
import { AppModule } from '../app.module.js';
import type { User } from '../auth/auth.service.js';
import { ADULTS, EVERYONE, IMPORTERS, type Role } from '../common/access.js';
import { UNPREFIXED } from '../common/api-path.js';
import { McpTools } from '../mcp/mcp-tools.service.js';
import { ReadTools } from '../mcp/read-tools.js';
import { type RoleRule, ROUTES, SENT_IDS, TOOLS } from './access-map.js';

interface Found {
  key: string;
  login: string;
  roles: string;
  confirm: string | undefined;
  way: string | undefined;
  /** Fields named `password` in the body. */
  passwords: string[];
  /** Places of ids in the query and body, read from their schemas. */
  sends: string[];
}

const ROLE_RULES: [RoleRule, readonly Role[]][] = [
  ['everyone', EVERYONE],
  ['importers', IMPORTERS],
  ['owner', ['owner']],
  ['adults', ADULTS],
];

function roleRule(roles: readonly Role[] | undefined): string {
  if (!roles) return 'default';
  const same = ROLE_RULES.find(([, r]) => r.length === roles.length && r.every((x) => roles.includes(x)));
  return same?.[0] ?? roles.join(',');
}

const meta = <T>(key: string, ...on: object[]): T | undefined =>
  on.map((o) => Reflect.getMetadata(key, o) as T | undefined).find((v) => v !== undefined);

type Json = {
  type?: string;
  exclusiveMinimum?: number;
  maximum?: number;
  properties?: Record<string, Json>;
  items?: Json;
} & Partial<Record<'anyOf' | 'oneOf' | 'allOf', Json[]>>;

/** Fields that look like a row id: a whole number above zero without an upper limit. */
function idFields(s: Json, at = ''): string[] {
  const id =
    s.type === 'integer' && s.exclusiveMinimum === 0 && (s.maximum ?? Infinity) >= Number.MAX_SAFE_INTEGER;
  return [
    ...(id ? [at] : []),
    ...Object.entries(s.properties ?? {}).flatMap(([k, x]) => idFields(x, at ? `${at}.${k}` : k)),
    ...(s.items ? idFields(s.items, `${at}[]`) : []),
    ...[...(s.anyOf ?? []), ...(s.oneOf ?? []), ...(s.allOf ?? [])].flatMap((x) => idFields(x, at)),
  ];
}

function passwordFields(s: Json, at = ''): string[] {
  return [
    ...Object.entries(s.properties ?? {}).flatMap(([k, x]) =>
      /password/i.test(k) ? [`${at}${k}`] : passwordFields(x, `${at}${k}.`),
    ),
    ...(s.items ? passwordFields(s.items, `${at}[].`) : []),
    ...[...(s.anyOf ?? []), ...(s.oneOf ?? []), ...(s.allOf ?? [])].flatMap((x) => passwordFields(x, at)),
  ];
}

/** Fields found in what `@ValidBody`, `@ValidQuery` and `@ListParams` of a method check. */
function sentBy(controller: object, method: string, fields: (s: Json) => string[]): string[] {
  const args = (Reflect.getMetadata('__routeArguments__', controller, method) ?? {}) as Record<
    string,
    { pipes?: { schema?: ZodType }[] }
  >;
  const schemas = Object.values(args).flatMap((a) => (a.pipes ?? []).flatMap((p) => p.schema ?? []));
  const found = schemas.flatMap((s) =>
    fields(z.toJSONSchema(s, { io: 'input', unrepresentable: 'any' }) as Json),
  );
  return [...new Set(found)].sort();
}

/** Every route Nest would serve, read from the decorators of every controller of the app. */
function routesOfApp(): Found[] {
  const seen = new Set<unknown>();
  const out: Found[] = [];
  const walk = (module: object) => {
    if (seen.has(module)) return;
    seen.add(module);
    for (const controller of (Reflect.getMetadata('controllers', module) ?? []) as (new () => object)[]) {
      const bases = [Reflect.getMetadata('path', controller) as string | string[]]
        .flat()
        .map((b) => b.replace(/^\/|\/$/g, ''))
        .map((b) => (UNPREFIXED.includes(b) ? `/${b}` : `/api/${b}`));
      const proto = controller.prototype as Record<string, object>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        const handler = proto[name];
        const path = meta<string>('path', handler);
        if (name === 'constructor' || path === undefined) continue;
        const method = RequestMethod[meta<number>('method', handler) ?? 0];
        const tail = path.replace(/^\/|\/$/g, '');
        for (const base of bases)
          out.push({
            key: `${method} ${base}${tail ? `/${tail}` : ''}`,
            login: meta<string>('auth', handler, controller) ?? 'session',
            roles: meta<boolean>('server', handler, controller)
              ? 'server'
              : roleRule(meta<Role[]>('roles', handler, controller)),
            confirm: meta<string>('confirmed', handler),
            way: meta<string>('way', handler),
            sends: sentBy(controller, name, idFields),
            passwords: sentBy(controller, name, passwordFields),
          });
      }
    }
    for (const m of (Reflect.getMetadata('imports', module) ?? []) as object[]) walk(m);
  };
  walk(AppModule);
  return out;
}

describe('access map of the API', () => {
  const app = routesOfApp();

  test('finds the routes of the app', () => {
    expect(app.length).toBeGreaterThan(100);
  });

  test('every route of the app has its access described', () => {
    const missing = app.filter((r) => !ROUTES[r.key]).map((r) => r.key);
    expect(missing, 'add these routes to testing/access-map.ts').toEqual([]);
  });

  test('describes no route the app does not have', () => {
    const keys = new Set(app.map((r) => r.key));
    expect(Object.keys(ROUTES).filter((k) => !keys.has(k))).toEqual([]);
  });

  test('the login and roles of every route match its decorators', () => {
    const differ = app
      .filter((r) => ROUTES[r.key])
      .filter((r) => ROUTES[r.key].login !== r.login || ROUTES[r.key].roles !== r.roles)
      .map((r) => `${r.key}: app ${r.login}/${r.roles}, map ${ROUTES[r.key].login}/${ROUTES[r.key].roles}`);
    expect(differ).toEqual([]);
  });

  test('the proof that it is the person is asked for where the map says', () => {
    const said = (of: [string, string | undefined][]) =>
      of.flatMap(([key, when]) => (when ? `${key} ${when}` : [])).sort();
    expect(said(app.map((r) => [r.key, r.confirm]))).toEqual(
      said(Object.entries(ROUTES).map(([key, r]) => [key, r.confirm])),
    );
  });

  test('a route of one way of signing in is refused when that way is off', () => {
    const said = (of: [string, string | undefined][]) =>
      of.flatMap(([key, way]) => (way ? `${key} ${way}` : [])).sort();
    expect(said(app.map((r) => [r.key, r.way]))).toEqual(
      said(Object.entries(ROUTES).map(([key, r]) => [key, r.way])),
    );
    // Whatever takes the password of an account belongs to the password.
    const taking = app.filter((r) => r.passwords.length && r.key.includes('/api/auth/'));
    expect(taking.filter((r) => r.way !== 'password').map((r) => r.key)).toEqual([]);
  });

  test('a password travels only to sign in, to be set, to confirm, and to a mailbox or a file', () => {
    expect(
      app
        .filter((r) => r.passwords.length)
        .map((r) => r.key)
        .sort(),
    ).toEqual([
      'PATCH /api/mail/passwords/:id',
      'POST /api/auth/access',
      'POST /api/auth/confirm',
      'POST /api/auth/join',
      'POST /api/auth/login',
      'POST /api/auth/password',
      'POST /api/auth/register',
      'POST /api/mail/passwords',
      'POST /api/mail/test',
      'PUT /api/mail/mailbox',
    ]);
  });

  test('every path parameter is a row id with its table or a fixed value', () => {
    const loose = Object.entries(ROUTES).flatMap(([key, r]) =>
      [...key.matchAll(/:(\w+)/g)]
        .map((m) => m[1])
        .filter((p) => !r.ids?.[p] && !r.values?.[p])
        .map((p) => `${key} :${p}`),
    );
    expect(loose).toEqual([]);
  });

  test('every id in a query or body names its table', () => {
    const sent = Object.fromEntries(app.filter((r) => r.sends.length).map((r) => [r.key, r.sends]));
    const mapped = Object.fromEntries(
      Object.entries(SENT_IDS).map(([key, s]) => [key, Object.keys(s.fields).sort()]),
    );
    expect(mapped, 'describe the ids in SENT_IDS of testing/access-map.ts').toEqual(sent);
    expect(Object.keys(sent).length).toBeGreaterThan(30);
  });

  test('a route with stored data needs a login', () => {
    const open = Object.entries(ROUTES).filter(([, r]) => r.login === 'public' && r.data !== 'none');
    expect(open).toEqual([]);
  });
});

const member = (role: Role, tokenScope: 'read' | 'write'): User =>
  ({ id: 1, householdId: 1, role, email: 'ola@example.com', name: 'Ola', tokenScope }) as User;

async function listFor(user: User) {
  const none = {} as never;
  const mcp = new McpTools(new ReadTools(none, none, none, none, none, none, none), none, none, none, none);
  const server = mcp.serverFor(user);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const { tools } = await client.listTools();
  await client.close();
  return tools;
}

const toolsFor = async (user: User) => (await listFor(user)).map((t) => t.name).sort();

describe('access map of the MCP tools', () => {
  test('every tool has its access described, and only tools that exist are', async () => {
    expect(await toolsFor(member('owner', 'write'))).toEqual(Object.keys(TOOLS).sort());
  });

  test.each([
    ['a read-only token', member('owner', 'read')],
    ['an importer', member('importer', 'write')],
    ['a viewer', member('viewer', 'write')],
    ['a child', member('child', 'write')],
  ])('%s gets only the tools that read', async (_, user) => {
    const reading = Object.keys(TOOLS).filter((t) => !TOOLS[t].writes);
    expect(await toolsFor(user)).toEqual(reading.sort());
  });

  test('every id argument of a tool names its table', async () => {
    const loose = (await listFor(member('owner', 'write'))).flatMap((t) =>
      Object.keys(t.inputSchema.properties ?? {})
        .filter((arg) => /^id$|Id$/.test(arg) && !TOOLS[t.name]?.ids?.[arg])
        .map((arg) => `${t.name} ${arg}`),
    );
    expect(loose).toEqual([]);
  });
});
