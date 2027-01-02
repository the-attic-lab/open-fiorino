import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RULES = [
  { pattern: /\$any\(/, where: /^apps\/web\//, say: 'use a template reference instead of $any()' },
  {
    pattern: /::ng-deep/,
    where: /^apps\/web\/src\/app\/(?!ui\/)/,
    say: 'style a child through an input or a CSS variable of the ui component',
  },
  {
    pattern: /(eslint|oxlint)-disable|@ts-ignore|@ts-nocheck/,
    where: /./,
    say: 'fix the cause instead of turning the check off',
  },
  { pattern: /\b(test|it|describe)\.only\(|\.fixme\(/, where: /./, say: 'no focused or parked tests' },
  {
    pattern: /<form(?![^>]*\[uiForm\])/,
    where: /^apps\/web\//,
    say: 'a form is <form [uiForm]="form" (submitted)="…">',
  },
  {
    pattern: /type="number"/,
    where: /^apps\/web\//,
    say: "a field for a number is <input uiInput uiNumber>: it takes the app's own format in every language",
  },
  {
    pattern: /font-size: (?!var\(--|inherit|max\(|min\(var)/,
    where: /^apps\/web\/src\/.*\.(ts|css)$/,
    say: 'a text size is one of the --type steps from styles.css (docs/design.md)',
  },
  {
    pattern: /border-radius:[^;]*(?<![.\d])([4-9]|\d{2,})(\.\d+)?px/,
    where: /^apps\/web\/src\/.*\.(ts|css)$/,
    say: 'corners are one of the --radius steps from styles.css (docs/design.md)',
  },
  {
    pattern: /font-weight: (?!400|500)/,
    where: /^apps\/web\/src\/.*\.(ts|css)$/,
    say: 'the weight is 400, or 500 for titles, buttons and key numbers',
  },
  {
    pattern: /: [^;]*#(?!fff\b)[0-9a-f]{3,8}\b[^;]*;/i,
    where: /^apps\/web\/src\/app\/(features|shell)\/.*\.(ts|css)$/,
    say: 'a colour is a variable from styles.css (docs/design.md)',
  },
  {
    pattern: /--message-|--mark\b|<ui-notice[^>]*\[?style/,
    where: /^apps\/web\/src\/app\/(features|shell)\//,
    say: 'a message takes its colours from ui-notice and its kind (docs/design.md)',
  },
  {
    pattern: /<svg|\p{Extended_Pictographic}/u,
    where: /^apps\/web\/src\/app\/(?!ui\/)/,
    say: 'icons and pictures are drawn by hand in ui/drawing: ui-icon, ui-scene, ui-picture',
  },
  {
    pattern: /\bHttpClient\b/,
    where: /^apps\/web\/src\/app\/(?!core\/api\.ts|app\.config\.ts)/,
    say: 'read through get/getPage and write through Api',
  },
  {
    pattern: /\b(log|Logger)\.(log|warn|error|debug|verbose|fatal)\((?!\s*('[^']*'[,)]|logLine`))/,
    andNext: /\b(log|Logger)\.(log|warn|error|debug|verbose|fatal)\(\s*$/,
    where: /^apps\/api\/src\/(?!.*\.spec\.ts$)/,
    say: 'a log line is a plain literal or logLine`…` from common/log.ts',
  },
];

const files = ['apps', 'e2e', 'integrations', 'scripts'].flatMap((dir) =>
  readdirSync(dir, { recursive: true })
    .map((f) => join(dir, String(f)))
    .filter((f) => /\.(ts|html|css|mjs)$/.test(f) && !/(^|\/)(node_modules|dist)\//.test(f)),
);

const self = 'scripts/check-rules.mjs';
const found = files.flatMap((file) => {
  if (file === self) return [];
  const lines = readFileSync(file, 'utf8').split('\n');
  return RULES.filter((r) => r.where.test(file)).flatMap((r) =>
    lines.flatMap((line, i) =>
      r.pattern.test(r.andNext?.test(line) ? `${line}${lines[i + 1]?.trim() ?? ''}` : line)
        ? [`${file}:${i + 1}: ${r.say}`]
        : [],
    ),
  );
});

// A rule of one line cannot see a selector and its colour on the next lines.
const paints = /ui-notice[^{};]*\{[^}]*?\b(color|background|border)[\w-]*\s*:/g;
for (const file of files.filter((f) => /^apps\/web\/src\/app\/(features|shell)\//.test(f))) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(paints))
    found.push(
      `${file}:${text.slice(0, m.index).split('\n').length}: a message takes its colours from ui-notice and its kind (docs/design.md)`,
    );
}

// Recordings of the changelog stay in the history of the repository for ever, so they are small.
for (const name of readdirSync('docs/changes')) {
  const file = join('docs/changes', name);
  if (statSync(file).size > 1_500_000 || !name.endsWith('.webp'))
    found.push(`${file}: a recording is a WebP of up to 1.5 MB (CONTRIBUTING.md, "The changelog")`);
}

if (found.length) {
  console.error(found.join('\n'));
  process.exit(1);
}
