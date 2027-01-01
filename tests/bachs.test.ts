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

/** Stands in for Bachs and Telegram. Bachs' answers are copied from its sandbox, 2026-12-29. */
type Page = Record<string, unknown> & { checkout_id: string };
const pages = new Map<string, Page>();
const made: { body: Record<string, unknown>; key: string }[] = [];
const sentBack: Record<string, unknown>[] = [];
type Button = { text: string; web_app?: { url: string }; copy_text?: { text: string } };
const said: { text: string; reply_markup?: { inline_keyboard: Button[][] } }[] = [];
let down = false;
let noAccounts = false;
/** Bachs is still working on the first request, and says so this many times. */
let busy = 0;
const fake = createServer((req, res) => {
  let raw = '';
  const say = (status: number, body: object) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  req.on('data', (b) => (raw += b)).on('end', () => {
    if (req.url!.startsWith('/bot')) { said.push(JSON.parse(raw)); return say(200, { ok: true, result: {} }); }
    if (down) return say(503, { detail: 'down', error_code: 'SERVICE_UNAVAILABLE' });
    if (req.url === '/v1/payment-methods') return say(200, { payment_methods: ['CRYPTO', 'NGN_BANK_TRANSFER', 'NGN_CARD', 'NGN_OPAY', 'SOMETHING_NEW'].map((id) => ({ id })) });
    if (req.method === 'GET') return say(200, pages.get(decodeURIComponent(req.url!.split('/').at(-1)!)) ?? {});
    const body = JSON.parse(raw) as Record<string, unknown>;
    if (req.url === '/v1/refunds') {
      if (body.charge_id === 'pay_opay') return say(400, { detail: 'Refunds are not supported for this charge', error_code: 'BAD_REQUEST' });
      sentBack.push(body);
      return say(201, { refund_id: 'rfnd_1', status: 'processing' });
    }
    if (req.url!.endsWith('/confirm')) return noAccounts ? say(400, { detail: 'no', error_code: 'BAD_REQUEST' })
      : say(201, { status: 'requires_action', next_step: { type: 'display_instructions', bank_account: { account_name: 'Ahia', account_number: '3822402160', bank_name: 'Test Bank' } } });
    if (busy-- > 0) return say(409, { detail: 'A request with this Idempotency-Key is still being processed. Please retry shortly.', error_code: 'IDEMPOTENCY_IN_PROGRESS' });
    made.push({ body, key: String(req.headers['idempotency-key']) });
    const id = `chk_${body.reference as string}`;
    const { amount, currency } = body.pricing as { amount: string; currency: string };
    pages.set(id, { checkout_id: id, status: 'open', payment_status: null, amount, currency, reference: body.reference, charge: null });
    say(201, { checkout_id: id, checkout_url: body.ui_mode === 'custom' ? null : `https://checkout.bachs.io/${id}`, status: 'open' });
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
    id, chat: c.id, page: `chk_${id}`, account: `chk_${id}:transfer`, item: i.id,
    status: async () => (await run<{ status: string }>('select status from orders where id = $1', [id]))[0].status,
    events: async () => (await run(`select 1 from messages where chat_id = $1 and who = 'event'`, [c.id])).length,
  };
}
const paid = (page: string, change: object = {}) => pages.set(page, { ...pages.get(page)!, status: 'completed', payment_status: 'succeeded', charge: { payment_id: 'pay_1', status: 'succeeded' }, ...change });

test('an order gets one bank account and one page, and only the transfer has the charge in it', async () => {
  const { waysToPay } = await load();
  const o = await order();
  const ways = await waysToPay(o.id);
  assert.deepEqual(ways, { bank: { bank_name: 'Test Bank', account_number: '3822402160', account_name: 'Ahia', amount: 22843 }, url: `https://checkout.bachs.io/${o.page}` });
  assert.deepEqual(await waysToPay(o.id), ways);
  const mine = made.filter((m) => String(m.body.reference).startsWith(o.id));
  assert.equal(mine.length, 2);
  for (const m of mine) {
    // On the page the seller pays it. In the account it is in the amount already, so Bachs must never add one.
    assert.deepEqual([m.body.pricing, m.body.customer_bears_fee], [{ currency: 'NGN', amount: m.body.reference === o.id ? '22500.00' : '22843.00' }, false]);
    assert.equal(m.body.expires_in_minutes, 30);
    assert.ok((m.body.customer as { email: string }).email, 'or Bachs asks the buyer for one');
  }
  assert.deepEqual(mine.find((m) => m.body.reference === o.id)!.body.payment_method_types, ['CRYPTO', 'NGN_CARD', 'NGN_OPAY', 'SOMETHING_NEW'], 'all that Bachs has, without the transfer that is in the chat');
});

test('without a bank account, the page takes transfers too', async () => {
  const { waysToPay } = await load();
  const o = await order();
  noAccounts = true;
  const ways = await waysToPay(o.id);
  noAccounts = false;
  assert.deepEqual(ways, { bank: null, url: `https://checkout.bachs.io/${o.page}` });
  assert.equal(made.find((m) => m.body.reference === o.id)!.body.payment_method_types, undefined);
});

test('whatever they pay with, the seller is charged what Bachs really kept', async () => {
  const { waysToPay, askBachs, run } = await load();
  const o = await order();
  await waysToPay(o.id);
  paid(o.page, { charge: { payment_id: 'pay_1', status: 'succeeded', payment_method: 'CRYPTO', currency: 'BNB_BEP20', amount: '0.03387425', fees: { amount: '0.00050811', currency: 'BNB_BEP20' }, merchant_bears_cost: true } });
  assert.deepEqual(await askBachs(o.page), { chat: o.chat });
  assert.deepEqual(await run('select payment_charge from orders where id = $1', [o.id]), [{ payment_charge: 337 }]);
});

test('the buyer pays the charge on a transfer, and the seller on card, OPay and the rest', async () => {
  const { waysToPay, askBachs, run } = await load();
  const cost = async (way: 'page' | 'account', charge: object) => {
    const o = await order();
    await waysToPay(o.id);
    paid(o[way], { charge: { payment_id: 'pay_1', status: 'succeeded', currency: 'NGN', ...charge } });
    await askBachs(o[way]);
    const [r] = await run<{ status: string; payment_charge: number; amount: number }>('select o.status, o.payment_charge, k.amount from orders o join checkouts k on k.order_id = o.id and k.paid_at is not null where o.id = $1', [o.id]);
    return [r.status, r.payment_charge, r.amount];
  };
  assert.deepEqual(await cost('account', { payment_method: 'NGN_BANK_TRANSFER', amount: '22843.00', amount_paid: '22843.00', fees: { amount: '342.65' }, merchant_bears_cost: true }), ['paid', 0, 22843]);
  assert.deepEqual(await cost('page', { payment_method: 'NGN_CARD', amount: '22500.00', amount_paid: '22500.00', fees: { amount: '450.00' }, merchant_bears_cost: true }), ['paid', 450, 22500]);
  // If Bachs takes more from the shop than the buyer paid on top, the seller's page has to show it.
  assert.deepEqual(await cost('account', { amount: '22843.00', amount_paid: '22843.00', fees: { amount: '456.86' }, merchant_bears_cost: true }), ['paid', 114, 22843]);
});

test('an account made before buyers paid the charge still asks for the price alone', async () => {
  const { payText } = await import('../lib/pay-text');
  const o = { total: 22500, goods: 20000, delivery: 2500, area: 'Yaba', address: '', phone: '', until: '3:05 pm', lines: [{ name: 'White sneakers', size: '43', quantity: 1 }] };
  const text = payText(o, { bank_name: 'Test Bank', account_number: '3822402160', account_name: 'Ahia' });
  assert.match(text, /Transfer ₦22,500 to/);
  assert.doesNotMatch(text, /payment charge/);
});

test('money that comes in twice for one order goes back', async () => {
  const { waysToPay, findPayments, run } = await load();
  const both = async (second: string, last: 'page' | 'account' = 'page') => {
    const o = await order();
    await waysToPay(o.id);
    const ask = { pause: 0, ask: async () => ({ reply: 'Your payment is confirmed, thank you.' }) };
    paid(last === 'page' ? o.account : o.page);
    await run(`update checkouts set checked_at = now() - interval '1 hour' where order_id = $1`, [o.id]);
    await findPayments(ask);
    assert.equal(await o.status(), 'paid');
    const amount = last === 'page' ? '22500.00' : '22843.00';
    paid(o[last], { charge: { payment_id: second, status: 'succeeded', currency: 'NGN', amount, amount_paid: amount, merchant_bears_cost: true } });
    await run(`update checkouts set checked_at = now() - interval '1 hour' where order_id = $1`, [o.id]);
    await findPayments(ask);
    await findPayments(ask);
    assert.equal(await o.events(), 1, 'the sale is not announced again');
    return said.at(-1)!.text;
  };
  const before = sentBack.length;
  assert.match(await both('pay_card'), /another ₦22,500 has come in for it\. We are sending that back to you now/);
  assert.equal(sentBack.length, before + 1);
  // OPay cannot be sent back by Bachs, so nobody may say that it is on its way.
  assert.match(await both('pay_opay'), /We will send that back to you/);
  assert.equal(sentBack.length, before + 1);
  assert.equal((await run('select 1 from checkouts where twice and refund_id is null')).length, 1, 'the owner has to do it');
  assert.match(await both('pay_opay', 'account'), /another ₦22,843 has come in for it/, 'with the charge they paid on a transfer');
});

test('money sent to the account of the wrong size pays for the size they changed to', async () => {
  const { waysToPay, askBachs, openOrder, all, run } = await load();
  const o = await order({ left: 2 });
  await waysToPay(o.id);
  const { releaseUnpaid } = await import('../lib/shop-data');
  await run(`insert into stock values ($1, '44', 1, 2)`, [o.item]);
  const [s] = await run<{ shop_id: string }>('select shop_id from orders where id = $1', [o.id]);
  await releaseUnpaid(run, o.chat);
  const now = await all((q) => openOrder(q, { shopId: s.shop_id, chatId: o.chat, buyer: 'Bisi', phone: '', area: 'Yaba', address: '', courier: '', delivery: 2500, gift: false, note: '', lines: [{ itemId: o.item, size: '44', quantity: 1, price: 20000 }], test: true }));
  paid(o.account);
  await askBachs(o.account);
  assert.equal(await o.status(), 'cancelled');
  assert.deepEqual(await run('select status from orders where id = $1', [now]), [{ status: 'paid' }]);
});

test('a paid order takes another size until it is packed', async () => {
  const { changeSize, all, confirmPayment, run } = await load();
  const o = await order();
  await run(`insert into stock values ($1, '44', 1, 1)`, [o.item]);
  await confirmPayment(o.id);
  const [{ number }] = await run<{ number: number }>('select number from orders where id = $1', [o.id]);
  const to44 = () => all((q) => changeSize(q, o.chat, number, { itemId: o.item, from: '43', to: '44' }));
  await to44();
  assert.deepEqual(await run('select size from order_lines where order_id = $1', [o.id]), [{ size: '44' }]);
  assert.deepEqual(await run('select size, left_count from stock where item_id = $1 order by size', [o.item]), [{ size: '43', left_count: 1 }, { size: '44', left_count: 0 }]);
  await run(`update orders set status = 'packed' where id = $1`, [o.id]);
  await assert.rejects(all((q) => changeSize(q, o.chat, number, { itemId: o.item, from: '44', to: '43' })));
});

test('an order is paid only when Bachs says that all of it came in, and only once', async () => {
  const { waysToPay, askBachs } = await load();
  const o = await order();
  await waysToPay(o.id);
  assert.equal(await askBachs(o.page), null);
  for (const wrong of [{ amount: '2250.00' }, { currency: 'USD' }, { reference: 'another order' }, { payment_status: 'processing' }, { status: 'open' }, { charge: { status: 'underpaid' } }, { charge: null }]) {
    paid(o.page, { amount: '22500.00', currency: 'NGN', reference: o.id, ...wrong });
    assert.equal(await askBachs(o.page), null, JSON.stringify(wrong));
    assert.equal(await o.status(), 'waiting', JSON.stringify(wrong));
  }
  paid(o.page, { amount: '22500.00', currency: 'NGN', reference: o.id });
  assert.deepEqual(await askBachs(o.page), { chat: o.chat });
  assert.equal(await o.status(), 'paid');
  assert.equal(await askBachs(o.page), null, 'the same notice twice');
  assert.equal(await o.events(), 1);
});

test('test money never pays for a real order', async () => {
  const { waysToPay, askBachs, run } = await load();
  const o = await order({ test: false });
  assert.equal(await waysToPay(o.id), null);
  await run(`insert into checkouts (order_id, minutes, outside_id, url) values ($1, 30, $2, 'x')`, [o.id, o.page]);
  pages.set(o.page, { checkout_id: o.page, amount: '22500.00', currency: 'NGN', reference: o.id });
  paid(o.page);
  assert.equal(await askBachs(o.page), null);
  assert.equal(await o.status(), 'waiting');
});

test('a notice counts only with the right signature, and then Bachs is asked', async () => {
  const { waysToPay } = await load();
  const { POST } = await import('../app/api/bachs/route');
  const o = await order();
  await waysToPay(o.id);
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
  const { waysToPay, findPayments, run } = await load();
  const o = await order();
  const gone = await order();
  await waysToPay(o.id);
  await waysToPay(gone.id);
  await run(`update orders set hold_until = now() - interval '1 minute' where id = any($1::uuid[])`, [[o.id, gone.id]]);
  const { releaseUnpaid } = await import('../lib/shop-data');
  await releaseUnpaid();
  assert.equal(await o.status(), 'cancelled');
  // Somebody else bought the second pair in the meantime.
  await run('update stock set left_count = 0 where item_id = $1', [gone.item]);
  paid(o.page);
  paid(gone.page);
  await run(`update checkouts set checked_at = now() - interval '1 hour' where order_id = any($1::uuid[])`, [[o.id, gone.id]]);
  const prompts: string[] = [];
  await findPayments({ pause: 0, ask: async (p) => { prompts.push(p); return { reply: 'Your payment is confirmed, thank you.' }; } });
  assert.equal(await o.status(), 'paid');
  assert.equal(await gone.status(), 'refund_asked');
  assert.equal(prompts.length, 2, 'both buyers hear it');
  assert.equal(await waysToPay(o.id), null, 'nothing to pay any more');
});

test('a buyer on Telegram can pay without leaving the chat, and sees the order once', async () => {
  const { run } = await load();
  const { deliver } = await import('../lib/send');
  const o = await order();
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', 'All set.', $2) returning id::text`, [o.chat, o.id]);
  assert.equal(await deliver(m.id), true);
  const { text, reply_markup } = said.at(-1)!;
  assert.match(text, /^All set\.\n\nWhite sneakers, size 43\nTo Yaba\.\n\nGoods ₦20,000\nDelivery ₦2,500\n\nTransfer ₦22,843 to\nTest Bank\n3822402160\nAhia\n\nThat is ₦22,500 and a ₦343 payment charge\. This account is only for this order, until \d+:\d\d [ap]m\./);
  for (const price of ['₦22,843', '₦22,500']) assert.equal(text.split(price).length, 2, price);
  assert.deepEqual(reply_markup!.inline_keyboard, [
    [{ text: 'Copy the account number', copy_text: { text: '3822402160' } }],
    [{ text: 'Card, OPay or another way', web_app: { url: `https://checkout.bachs.io/${o.page}` } }],
  ]);
});

test('someone who has just paid is not left waiting: a new payment is asked about at every look', async () => {
  const { waysToPay, findPayments, run } = await load();
  const o = await order();
  await waysToPay(o.id);
  paid(o.account);
  await run(`update checkouts set checked_at = now()`);
  await run(`update checkouts set checked_at = now() - interval '5 seconds' where order_id = $1`, [o.id]);
  await findPayments({ pause: 0, ask: async () => ({ reply: 'Your payment is confirmed, thank you.' }) });
  assert.equal(await o.status(), 'paid');
});

test('when Bachs is slow, the buyer hears so and still gets the one account in the chat', async () => {
  const { run, waysToPay } = await load();
  const { deliver } = await import('../lib/send');
  const o = await order();
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', 'All set.', $2) returning id::text`, [o.chat, o.id]);
  busy = 2;
  const from = said.length;
  assert.equal(await deliver(m.id, 50), true);
  const [first, second, ...more] = said.slice(from).map((s) => s.text);
  assert.equal(first, 'All set.\n\nYour payment details are coming, one moment.');
  assert.match(second, /^White sneakers, size 43\n[^]*Transfer ₦22,843 to\nTest Bank\n3822402160/);
  assert.equal(more.length, 0);
  assert.equal(made.filter((x) => x.body.reference === `${o.id}:transfer`).length, 1);
  assert.equal((await waysToPay(o.id))!.bank!.account_number, '3822402160');
});

test('a page that offers transfers never gets an account beside it, so nobody has two to pay', async () => {
  const { waysToPay } = await load();
  const o = await order();
  noAccounts = true;
  const first = await waysToPay(o.id);
  noAccounts = false;
  assert.deepEqual(await waysToPay(o.id), first);
});

test('when no payment can be made at all, the buyer who was told to wait hears that too', async () => {
  const { run } = await load();
  const { deliver } = await import('../lib/send');
  const o = await order();
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', 'All set.', $2) returning id::text`, [o.chat, o.id]);
  down = true;
  const from = said.length;
  assert.equal(await deliver(m.id, 50), false);
  down = false;
  assert.deepEqual(said.slice(from).map((s) => s.text), ['All set.\n\nYour payment details are coming, one moment.', 'Sorry, we could not get your payment details. Send us a message here and we will try again.']);
});
