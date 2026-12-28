import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

test('a busy Google is asked again before anyone gives up', async () => {
  let asked = 0;
  const google = createServer((_, res) => {
    // Both models are busy the first time round.
    res.statusCode = ++asked <= 2 ? 503 : 200;
    res.end(JSON.stringify(asked <= 2 ? { error: { message: 'busy' } } : { candidates: [{ content: { parts: [{ text: '{"reply":"Hello!"}' }] } }] }));
  });
  await new Promise<void>((r) => google.listen(0, '127.0.0.1', r));
  process.env.GEMINI_API = `http://127.0.0.1:${(google.address() as AddressInfo).port}`;
  process.env.GEMINI_API_KEY = 'fake';
  process.env.GEMINI_MODELS = 'cheap,second';
  try {
    const { askGemini } = await import('../lib/agent/gemini');
    assert.equal((await askGemini('hi')).reply, 'Hello!');
  } finally {
    google.close();
  }
});
