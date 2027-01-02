import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { relative, resolve } from 'node:path';

/** Code that computes money or reads files: each of these needs this much branch coverage. */
const BRANCHES = 95;
const GUARDED = [
  /^apps\/api\/src\/[^/]+\/engine\.ts$/,
  /^apps\/api\/src\/bank\/parsers\/(?!index\.ts$)[^/]+\.ts$/,
  /^apps\/api\/src\/imports\/(sheets|settle|adapters\/(common|integration|mapped))\.ts$/,
  /^apps\/api\/src\/imports\/adapters\/[^/]+\/(?!index\.ts$)[^/]+\.ts$/,
  /^apps\/api\/src\/mail\/(mime|address)\.ts$/,
  /^apps\/api\/src\/(bank\/balance|investments\/(bonds|mix)|loans\/(payments|payoff)|tax\/relief|prices\/isin|mcp\/months|things\/sales)\.ts$/,
  /^apps\/web\/src\/app\/features\/[^/]+\/[a-z-]*model\.ts$/,
  /^apps\/web\/src\/app\/shell\/search-model\.ts$/,
  /^apps\/web\/src\/app\/ui\/(format|chart\/geometry)\.ts$/,
  /^apps\/web\/src\/app\/core\/data-source\.ts$/,
];

const root = resolve(import.meta.dirname, '..');
/** `--lines`: also what `coverage-all.mjs` reads. */
const lines = process.argv.includes('--lines');
const APPS = [
  {
    dir: 'apps/api',
    run: [
      'npx',
      'vitest',
      'run',
      '--coverage.enabled',
      '--coverage.reporter=json-summary',
      '--coverage.reporter=text-summary',
      ...(lines ? ['--coverage.reporter=json'] : []),
    ],
    summary: 'apps/api/coverage/coverage-summary.json',
  },
  {
    dir: 'apps/web',
    run: [
      'npx',
      'ng',
      'test',
      '--watch=false',
      '--coverage',
      '--coverage-reporters=json-summary',
      '--coverage-reporters=text-summary',
      ...(lines ? ['--coverage-reporters=json'] : []),
    ],
    summary: 'apps/web/coverage/web/coverage-summary.json',
  },
];

const low = [];
/** Guarded files on the disk: one that no test loads is not in a report at all. */
const waiting = new Set(
  ['apps/api/src', 'apps/web/src'].flatMap((dir) =>
    readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })
      .map((f) => `${dir}/${f.replaceAll('\\', '/')}`)
      .filter((f) => !f.endsWith('.spec.ts') && GUARDED.some((p) => p.test(f))),
  ),
);
const guarded = waiting.size;
for (const app of APPS) {
  rmSync(resolve(root, app.dir, 'coverage'), { recursive: true, force: true });
  execFileSync(app.run[0], app.run.slice(1), { cwd: resolve(root, app.dir), stdio: 'inherit' });
  const summary = JSON.parse(readFileSync(resolve(root, app.summary), 'utf8'));
  for (const [file, cov] of Object.entries(summary)) {
    const name = relative(root, file);
    if (!waiting.delete(name)) continue;
    if (cov.branches.pct < BRANCHES) low.push(`${name}: ${cov.branches.pct}% of branches`);
  }
}

low.push(...[...waiting].map((name) => `${name}: no test loads it`));
if (low.length) {
  console.error(`\nBelow ${BRANCHES}% branch coverage:\n${low.join('\n')}`);
  process.exit(1);
}
console.log(`\n${guarded} engines and parsers have at least ${BRANCHES}% branch coverage.`);
