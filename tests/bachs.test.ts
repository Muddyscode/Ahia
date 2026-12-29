import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-bachs-'));
process.env.BACHS_SECRET_KEY = 'sk_sandbox_fake';
process.env.BACHS_WEBHOOK_SECRET = 'whsec_fake';
process.env.TELEGRAM_BOT_TOKEN = 'fake';

/** Stands in for Bachs and Telegram. Follows docs.bachs.io, read 2026-12-29. */
type Page = Record<string, unknown> & { checkout_id: string };
const pages = new Map<string, Page>();
const made: { body: Record<string, unknown>; key: string }[] = [];
const said: { text: string; reply_markup?: { inline_keyboard: { url?: string; text: string }[][] } }[] = [];
let down = false;
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (b) => (raw += b)).on('end', () => {
    if (req.url!.startsWith('/bot')) { said.push(JSON.parse(raw)); return res.end('{"ok":true,"result":{}}'); }
    if (down) { res.statusCode = 503; return res.end('{"detail":"down","error_code":"SERVICE_UNAVAILABLE"}'); }
    if (req.method === 'GET') return res.end(JSON.stringify(pages.get(req.url!.split('/').at(-1)!) ?? {}));
    const body = JSON.parse(raw) as Record<string, unknown>;
    const key = String(req.headers['idempotency-key']);
    made.push({ body, key });
    const id = `chk_${key.slice(6)}`;
    const { amount, currency } = body.pricing as { amount: string; currency: string };
    pages.set(id, { checkout_id: id, status: 'open', payment_status: null, amount, currency, reference: body.reference, charge: null });
    res.statusCode = 201;
    res.end(JSON.stringify({ checkout_id: id, checkout_url: `https://checkout.bachs.io/${id}`, status: 'open' }));
  });
});
before(async () => {
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  process.env.BACHS_API = process.env.TELEGRAM_API = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
});
after(() => fake.close());

const load = async () => ({ ...(await import('../lib/db')), ...(await import('../lib/bachs')), ...(await import('../lib/find-payments')), ...(await import('../lib/payments')) });
let n = 0;
async function order({ test = true, left = 1 } = {}) {
  const { run, all, openOrder } = await load();
  const me = `bachs-${++n}`;
  const [o] = await run<{ id: string }>('insert into owners (phone) values ($1) returning id', [me]);
  const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, opened_at) values ($1, $2, 'Ziva', now()) returning id`, [o.id, me]);
  const [i] = await run<{ id: string }>(`insert into items (shop_id, name, price, lowest) values ($1, 'White sneakers', 20000, 15000) returning id`, [s.id]);
  await run(`insert into stock values ($1, '43', 0, $2)`, [i.id, left]);
  const [c] = await run<{ id: string }>(`insert into chats (shop_id, app, app_user) values ($1, 'tg', $2) returning id`, [s.id, me]);
  const id = await all((q) => openOrder(q, { shopId: s.id, chatId: c.id, buyer: 'Bisi', phone: '', area: 'Yaba', address: '', courier: '', delivery: 2500, gift: false, note: '', lines: [{ itemId: i.id, size: '43', quantity: 1, price: 20000 }], test }));
  return {
    id, chat: c.id, page: `chk_${id}`, item: i.id,
    status: async () => (await run<{ status: string }>('select status from orders where id = $1', [id]))[0].status,
    events: async () => (await run(`select 1 from messages where chat_id = $1 and who = 'event'`, [c.id])).length,
  };
}
const paid = (page: string, change: object = {}) => pages.set(page, { ...pages.get(page)!, status: 'completed', payment_status: 'succeeded', charge: { payment_id: 'pay_1', status: 'succeeded' }, ...change });

test('one payment page for one order, in naira, for the whole price', async () => {
  const { payAt } = await load();
  const o = await order();
  const [a, b] = [await payAt(o.id), await payAt(o.id)];
  assert.equal(a, `https://checkout.bachs.io/${o.page}`);
  assert.equal(b, a);
  const mine = made.filter((m) => m.body.reference === o.id);
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0].body.pricing, { currency: 'NGN', amount: '22500.00' });
  assert.equal(mine[0].body.expires_in_minutes, 30);
  assert.equal(mine[0].body.success_url, undefined, 'Bachs refuses the address of a laptop');
});

test('an order is paid only when Bachs says that all of it came in, and only once', async () => {
  const { payAt, askBachs } = await load();
  const o = await order();
  await payAt(o.id);
  assert.equal(await askBachs(o.page), null);
  for (const wrong of [{ amount: '2250.00' }, { currency: 'USD' }, { reference: 'another order' }, { payment_status: 'processing' }, { status: 'open' }, { charge: { status: 'underpaid' } }, { charge: null }]) {
    paid(o.page, { amount: '22500.00', currency: 'NGN', reference: o.id, ...wrong });
    assert.equal(await askBachs(o.page), null, JSON.stringify(wrong));
    assert.equal(await o.status(), 'waiting', JSON.stringify(wrong));
  }
  paid(o.page, { amount: '22500.00', currency: 'NGN', reference: o.id });
  assert.equal(await askBachs(o.page), o.chat);
  assert.equal(await o.status(), 'paid');
  assert.equal(await askBachs(o.page), null, 'the same notice twice');
  assert.equal(await o.events(), 1);
});

test('test money never pays for a real order', async () => {
  const { payAt, askBachs, run } = await load();
  const o = await order({ test: false });
  assert.equal(await payAt(o.id), null);
  await run(`insert into checkouts (order_id, minutes, outside_id, url) values ($1, 30, $2, 'x')`, [o.id, o.page]);
  pages.set(o.page, { checkout_id: o.page, amount: '22500.00', currency: 'NGN', reference: o.id });
  paid(o.page);
  assert.equal(await askBachs(o.page), null);
  assert.equal(await o.status(), 'waiting');
});

test('a notice counts only with the right signature, and then Bachs is asked', async () => {
  const { payAt } = await load();
  const { POST } = await import('../app/api/bachs/route');
  const o = await order();
  await payAt(o.id);
  const raw = JSON.stringify({ id: 'evt_1', type: 'collection.succeeded', data: { checkout_id: o.page, status: 'SUCCEEDED', amount: '22500.00' } });
  const send = (secret: string, at = Math.floor(Date.now() / 1000), body = raw, extra = '') => POST(new Request('http://x/api/bachs', {
    method: 'POST', body, headers: { 'x-bachs-signature-v2': `t=${at},${extra}v1=${createHmac('sha256', secret).update(`${at}.${raw}`).digest('hex')}` },
  }));
  assert.equal((await send('wrong')).status, 400);
  assert.equal((await send('whsec_fake', Math.floor(Date.now() / 1000) - 3600)).status, 400, 'an old copy');
  assert.equal((await send('whsec_fake', undefined, raw.replace('22500', '1'))).status, 400, 'changed on the way');
  assert.equal((await POST(new Request('http://x', { method: 'POST', body: raw }))).status, 400);
  assert.equal((await send('whsec_fake')).status, 200);
  assert.equal(await o.status(), 'waiting', 'the notice says paid, but Bachs itself does not');
  down = true;
  assert.equal((await send('whsec_fake')).status, 503, 'so that Bachs sends it again');
  down = false;
});

test('a payment is found when no notice comes, even after the order closed', async () => {
  const { payAt, findPayments, run } = await load();
  const o = await order();
  const gone = await order();
  await payAt(o.id);
  await payAt(gone.id);
  await run(`update orders set hold_until = now() - interval '1 minute' where id = any($1::uuid[])`, [[o.id, gone.id]]);
  const { releaseUnpaid } = await import('../lib/shop-data');
  await releaseUnpaid();
  assert.equal(await o.status(), 'cancelled');
  // Somebody else bought the second pair in the meantime.
  await run('update stock set left_count = 0 where item_id = $1', [gone.item]);
  paid(o.page);
  paid(gone.page);
  await run(`update checkouts set checked_at = now() - interval '1 hour'`);
  const prompts: string[] = [];
  await findPayments({ pause: 0, ask: async (p) => { prompts.push(p); return { reply: 'Your payment is confirmed, thank you.' }; } });
  assert.equal(await o.status(), 'paid');
  assert.equal(await gone.status(), 'refund_asked');
  assert.equal(prompts.length, 2, 'both buyers hear it');
  assert.equal(await payAt(o.id), null, 'nothing to pay any more');
});

test('from a laptop, the Pay button in Telegram opens Bachs', async () => {
  const { run } = await load();
  const { deliver } = await import('../lib/send');
  const o = await order();
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', '₦22,500 delivered.', $2) returning id::text`, [o.chat, o.id]);
  assert.equal(await deliver(m.id), true);
  assert.deepEqual(said.at(-1)!.reply_markup!.inline_keyboard[0][0], { text: 'Pay ₦22,500', url: `https://checkout.bachs.io/${o.page}` });
});
