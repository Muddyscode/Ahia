import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/** Each database runs a table file once and never looks at it again, so a later change to it would reach only new databases. */
test('table files that have been shared never change', () => {
  const locked = new Map(readFileSync('db/locked.txt', 'utf8').trim().split('\n').map((l) => l.split('  ') as [string, string]).map(([sum, name]) => [name, sum]));
  const files = readdirSync('db').filter((f) => f.endsWith('.sql')).sort();
  for (const name of files) {
    const sum = createHash('sha256').update(readFileSync(`db/${name}`)).digest('hex');
    assert.ok(locked.has(name), `${name} is new. When it is finished, run: (cd db && sha256sum *.sql > locked.txt)`);
    assert.equal(sum, locked.get(name), `${name} has already run in real databases, so it cannot change. Undo that, and put the change in a new file with the next number.`);
  }
  assert.deepEqual([...locked.keys()].filter((f) => !files.includes(f)), [], 'a table file is gone, but databases that ran it still have its tables');
});
