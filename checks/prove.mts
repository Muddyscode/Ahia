/**
 * Puts every old bug back, one at a time, in a copy of the code, and expects a check to fail.
 *   npm run prove                 all of them
 *   npm run prove -- delivery     only those with "delivery" in their name
 *   npm run prove -- 1/3          the first third, so that three machines can share the work
 */
import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { OLD_BUGS, type OldBug } from './old-bugs';

const root = process.cwd();
const only = process.argv.slice(2).join(' ').toLowerCase();
const [, part, parts] = (/^(\d+)\/(\d+)$/.exec(only) ?? []).map(Number);
const bugs = OLD_BUGS.filter((b, i) => (parts ? i % parts === part - 1 : b.what.toLowerCase().includes(only)));
// Tests come first: they show that the bug itself is seen, and not only that the edit left something unused.
const CHECKS: [name: string, command: string][] = [['tests', 'npm test'], ['lint', 'npm run lint'], ['types', 'npm run types']];
// The copies share one node_modules through a link, which only webpack follows.
const SCREENS: typeof CHECKS = [['screens', 'npx next build --webpack && npm run screens']];
const SKIP = new Set(['node_modules', '.git', '.next', '.data', 'tsconfig.tsbuildinfo']);

/** Which check fails first, or null when all of them pass. */
async function firstToFail(dir: string, checks: typeof CHECKS, stdio: 'ignore' | 'inherit' = 'ignore'): Promise<string | null> {
  for (const [name, command] of checks) {
    const code = await new Promise((done) => spawn('sh', ['-c', command], { cwd: dir, stdio, env: { ...process.env, AHIA_PROVING: '1' } }).on('exit', done));
    if (code !== 0) return name;
  }
  return null;
}

function copy() {
  const dir = mkdtempSync(path.join(tmpdir(), 'ahia-prove-'));
  cpSync(root, dir, { recursive: true, filter: (from) => !SKIP.has(path.relative(root, from)) });
  symlinkSync(path.join(root, 'node_modules'), path.join(dir, 'node_modules'));
  return dir;
}

const missed: string[] = [];
const by: Record<string, number> = {};
async function prove(dir: string, bug: OldBug) {
  const file = path.join(dir, bug.file);
  const good = readFileSync(file, 'utf8');
  // Found once, or the edit may land in the wrong place. An empty find adds to the start of the file.
  if (bug.find && good.split(bug.find).length !== 2) {
    missed.push(bug.what);
    console.log(`STALE   ${bug.what}\n        its edit no longer fits ${bug.file}; write it again in checks/old-bugs.ts`);
    return;
  }
  writeFileSync(file, bug.find ? good.replace(bug.find, () => bug.put) : bug.put + good);
  const caught = await firstToFail(dir, bug.screen ? SCREENS : CHECKS);
  writeFileSync(file, good);
  if (caught) by[caught] = (by[caught] ?? 0) + 1;
  else missed.push(bug.what);
  console.log(`${caught ? caught.padEnd(7) : 'MISSED '} ${bug.what}`);
}

// With nothing put back, every check has to pass. Otherwise a failure proves nothing.
const clean = copy();
const broken = await firstToFail(clean, CHECKS, 'inherit') ?? (bugs.some((b) => b.screen) ? await firstToFail(clean, SCREENS, 'inherit') : null);
rmSync(clean, { recursive: true, force: true });
if (broken) {
  console.error(`The code already fails (${broken}) with no old bug in it. Fix that first.`);
  process.exit(1);
}

const queue = [...bugs];
await Promise.all(Array.from({ length: Math.max(1, Math.min(3, availableParallelism() - 1)) }, async () => {
  const dir = copy();
  try {
    for (let bug = queue.shift(); bug; bug = queue.shift()) await prove(dir, bug);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}));
const caught = bugs.length - missed.length;
console.log(`\n${caught} of ${bugs.length} old bugs are caught (${Math.round((caught / bugs.length) * 100)}%). ${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(', ')}.`);
if (missed.length) process.exit(1);
