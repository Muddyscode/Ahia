import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OLD_BUGS } from '../checks/old-bugs';

// Skipped while a bug is put back: its edit is gone from that copy, so this would fail and count every bug as caught.
test('every old bug still fits the code, so npm run prove can put it back', { skip: process.env.AHIA_PROVING === '1' }, () => {
  const stale = OLD_BUGS.filter((b) => b.find && readFileSync(b.file, 'utf8').split(b.find).length !== 2).map((b) => b.what);
  assert.deepEqual(stale, [], 'the code moved: write these again in checks/old-bugs.ts');
});
