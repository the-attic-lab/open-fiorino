import { type ChildProcess, spawn } from 'node:child_process';
import { createServer } from 'node:net';

/** Ports each worker may give out; twelve workers fit in the 500 after `E2E_PORT`. */
const SLICE = 40;
let next = 0;

const free = (port: number) =>
  new Promise<boolean>((done) => {
    const probe = createServer();
    probe.once('error', () => done(false));
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(true)));
  });

/**
 * A port nobody listens on, from the ports after `E2E_PORT` that belong to this worker. They lie below the range the
 * system gives to outgoing connections, so none can take it between this check and the start of the app.
 */
export async function freePort(): Promise<number> {
  const base =
    Number(process.env['E2E_PORT'] ?? 4410) + 1 + Number(process.env['TEST_PARALLEL_INDEX'] ?? 0) * SLICE;
  for (let tried = 0; tried < SLICE; tried++) {
    const port = base + (next++ % SLICE);
    if (await free(port)) return port;
  }
  throw new Error(`No free port from ${base} to ${base + SLICE - 1}`);
}

/** The built app with `env`. `out` gets each line it writes, errors too; errors are also shown. */
export function launch(env: NodeJS.ProcessEnv, out?: (line: string) => void) {
  const said: string[] = [];
  const app = spawn('node', ['apps/api/dist/main.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const heard = (chunk: Buffer) => {
    for (const line of chunk.toString().split('\n').filter(Boolean)) {
      said.push(line);
      out?.(line);
    }
  };
  app.stdout.on('data', heard);
  app.stderr.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk);
    heard(chunk);
  });
  return { app, said };
}

/**
 * Waits until the app says it listens and answers its health check. Fails at once with what it wrote when it ends
 * first, so a server of another run on the same port can never stand in for it.
 */
export async function ready(
  { app, said }: { app: ChildProcess; said: string[] },
  port: number,
  timeout = 30_000,
) {
  const tail = () => said.slice(-30).join('\n');
  const mark = new RegExp(`http://localhost:${port}(?!\\d)`);
  const listens = () => said.some((line) => mark.test(line));
  const until = Date.now() + timeout;
  for (;;) {
    if (app.exitCode !== null || app.signalCode !== null) {
      throw new Error(
        `The app ended before it was ready (${app.signalCode ?? `code ${app.exitCode}`}):\n${tail()}`,
      );
    }
    if (
      listens() &&
      (await fetch(`http://127.0.0.1:${port}/api/health`).then(
        (r) => r.ok,
        () => false,
      ))
    )
      return;
    if (Date.now() > until) throw new Error(`The app was not ready in ${timeout} ms:\n${tail()}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
