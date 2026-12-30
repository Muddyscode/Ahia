import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import type { Answered, View } from '../lib/agent/rules';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-cards-'));
process.env.BACHS_SECRET_KEY = 'sk_sandbox_fake';
process.env.BACHS_WEBHOOK_SECRET = 'whsec_fake';
process.env.TELEGRAM_BOT_TOKEN = 'fake';

/**
 * Stands in for Bachs and Telegram. Saving and charging a card follow Bachs' guide "Charge a saved card" as it stood on
 * 2026-12-30. They have not been seen on its sandbox yet: `npm run live:card` does that.
 */
type Obj = Record<string, unknown>;
const pages = new Map<string, Obj>();
const charges = new Map<string, Obj>();
const byKey = new Map<string, Obj>();
let posts: Obj[] = [];
let refunds: Obj[] = [];
type Sent = { text?: string; chat_id?: string; id: number; reply_markup?: { inline_keyboard: { text: string; callback_data?: string; web_app?: { url: string } }[][] } };
let said: Sent[] = [];
/** What the bank does with a charge on a kept card. */
let bank: 'succeeded' | 'failed' | 'processing' | 'gone' | 'lost answer' | 'down' = 'succeeded';
let fee = 'org_pays';
let at = 1000; // Telegram numbers all messages in a chat, from both sides, in one row.
const fake = createServer((req, res) => {
  let raw = '';
  const say = (status: number, body: object) => { res.statusCode = status; res.end(JSON.stringify(body)); };
  req.on('data', (b) => (raw += b)).on('end', () => {
    const url = decodeURIComponent(req.url!);
    if (url.startsWith('/bot')) {
      const id = ++at;
      if (url.endsWith('/sendMessage')) said.push({ ...(JSON.parse(raw) as Sent), id });
      return say(200, { ok: true, result: { message_id: id } });
    }
    if (url === '/v1/payment-methods') return say(200, { payment_methods: ['NGN_BANK_TRANSFER', 'NGN_CARD', 'NGN_OPAY'].map((id) => ({ id })) });
    if (url === '/v1/accounts/checkout/settings') return say(200, { fee_preference: fee, enabled_payment_methods: { NGN_CARD: { enabled: true } } });
    if (url.startsWith('/v1/payments?search=')) return bank === 'down' ? say(503, {}) : say(200, { items: [...charges.values()].filter((c) => c.reference === url.split('=')[1]).map((c) => ({ id: c.payment_id, reference: c.reference })) });
    if (url.startsWith('/v1/payments/')) return say(200, charges.get(url.split('/').at(-1)!)!);
    if (req.method === 'GET') return say(200, pages.get(url.split('/').at(-1)!) ?? {});
    const body = JSON.parse(raw) as Obj;
    if (url === '/v1/refunds') { refunds.push(body); return say(201, { refund_id: 'rfnd_1' }); }
    if (url === '/v1/charges') {
      const key = String(req.headers['idempotency-key']);
      posts.push({ ...body, key });
      if (bank === 'down') return say(503, { error_code: 'SERVICE_UNAVAILABLE' });
      if (byKey.has(key)) return say(201, byKey.get(key)!);
      if ([...charges.values()].some((c) => c.reference === body.reference)) return say(400, { error_code: 'DUPLICATE_REFERENCE' });
      if (bank === 'gone') return say(400, { error_code: 'PAYMENT_METHOD_UNUSABLE' });
      const c = { payment_id: `ch_${charges.size + 1}`, status: ['failed', 'processing'].includes(bank) ? bank : 'succeeded', amount: body.amount, amount_paid: body.amount, currency: body.currency, reference: body.reference, payment_method: 'NGN_CARD', fees: { amount: '450.00' }, merchant_bears_cost: true, failure_message: bank === 'failed' ? 'Do not honour' : null };
      charges.set(c.payment_id, c);
      if (bank === 'lost answer') { bank = 'succeeded'; return say(500, { error_code: 'INTERNAL_SERVER_ERROR' }); }
      byKey.set(key, c);
      return say(201, c);
    }
    if (url.endsWith('/confirm')) return say(201, { next_step: { bank_account: { account_name: 'Ahia', account_number: '3822402160', bank_name: 'Test Bank' } } });
    const id = `chk_${body.reference as string}`;
    pages.set(id, { checkout_id: id, status: 'open', ...(body.pricing as object), reference: body.reference, asked: body });
    say(201, { checkout_id: id, checkout_url: body.ui_mode === 'custom' ? null : `https://checkout.bachs.io/${id}`, status: 'open' });
  });
});
before(async () => {
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  process.env.BACHS_API = process.env.TELEGRAM_API = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
});
beforeEach(() => { posts = []; refunds = []; said = []; bank = 'succeeded'; fee = 'org_pays'; (globalThis as { ahiaCards?: unknown }).ahiaCards = undefined; });
after(() => fake.close());

const load = async () => ({ ...(await import('../lib/db')), ...(await import('../lib/bachs')), ...(await import('../lib/find-payments')), ...(await import('../lib/payments')), ...(await import('../lib/saved-cards')), ...(await import('../lib/send')), ...(await import('../lib/agent/answer')), ...(await import('../lib/telegram')) });
let n = 0;
/** A shop and a buyer in its Telegram chat, who has a saved card unless told otherwise. */
async function buyer({ card = true, person = 5000 + ++n } = {}) {
  const { run, all, openOrder, deliver, answer, receive } = await load();
  const slug = `cards-${++n}`;
  const [o] = await run<{ id: string }>('insert into owners (phone) values ($1) returning id', [slug]);
  const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, opened_at) values ($1, $2, 'Ziva', now()) returning id`, [o.id, slug]);
  const [i] = await run<{ id: string }>(`insert into items (shop_id, name, price, lowest) values ($1, 'White sneakers', 20000, 15000) returning id`, [s.id]);
  await run(`insert into stock values ($1, '43', 0, 9), ($1, '44', 1, 9)`, [i.id]);
  await run('insert into telegram_people values ($1, $2) on conflict (person) do update set shop_id = excluded.shop_id', [String(person), s.id]);
  const [c] = await run<{ id: string }>(`insert into chats (shop_id, app, app_user) values ($1, 'tg', $2) returning id`, [s.id, String(person)]);
  if (card) await run(`insert into saved_cards (chat_id, customer_id, brand, last4, test) values ($1, $2, 'visa', '4242', true)`, [c.id, `cust_${slug}`]);
  const prompts: string[] = [];
  const tools = { pause: 0, ask: async (p: string): Promise<Answered> => { prompts.push(p); return { reply: p.includes('SYSTEM: Bachs confirmed') ? 'Your payment is confirmed, thank you.' : 'Say yes to pay, or tell me what to change.' }; } };
  return {
    chat: c.id, person, prompts, customer: `cust_${slug}`, tools, item: i.id,
    async sell(size = '43', price = 20000) {
      const id = await all((q) => openOrder(q, { shopId: s.id, chatId: c.id, buyer: 'Bisi', phone: '', area: 'Yaba', address: '', courier: '', delivery: 2500, gift: false, note: '', lines: [{ itemId: i.id, size, quantity: 1, price }], test: true }));
      const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', 'All set.', $2) returning id::text`, [c.id, id]);
      assert.equal(await deliver(m.id), true);
      return id;
    },
    async write(text: string, more: object = {}, message_id = ++at) {
      await receive({ update_id: ++at, message: { message_id, from: { id: person }, chat: { id: person, type: 'private' }, text, ...more } });
      await answer(c.id, tools);
    },
    tap: async (data: string, from = person) => { await (await receive({ update_id: ++at, callback_query: { id: 'q', from: { id: from }, data } }))!(); },
  };
}
const statusOf = async (id: string) => (await (await load()).run<{ status: string }>('select status from orders where id = $1', [id]))[0].status;
const buttons = (s: Sent) => s.reply_markup!.inline_keyboard.map(([b]) => b);

test('someone without a saved card is offered it once, by a button of its own, and only that button keeps the card', async () => {
  const { run, findPayments } = await load();
  const b = await buyer({ card: false });
  const id = await b.sell();
  assert.deepEqual(buttons(said[0]).map((x) => x.text), ['Copy the account number', 'Card, OPay or another way', 'Card, and save it for next time']);
  assert.match(said[0].text!, /\n\nSave your card with Bachs, and next time you pay by just saying yes here\.$/);
  const ask = (ref: string) => pages.get(`chk_${ref}`)!.asked as Obj;
  assert.equal(ask(id).save_payment_method, undefined);
  assert.equal(ask(`${id}:transfer`).save_payment_method, undefined);
  const save = ask(`${id}:save`);
  assert.deepEqual([save.save_payment_method, save.payment_method_types, save.pricing, save.customer_bears_fee], [true, ['NGN_CARD'], { currency: 'NGN', amount: '22500.00' }, false]);
  assert.deepEqual(save.customer, { email: `receipts+${id}@example.com` }, 'a new person at Bachs for each card');
  pages.set(`chk_${id}:save`, { ...pages.get(`chk_${id}:save`)!, status: 'completed', payment_status: 'succeeded', customer: { id: 'cust_new' }, charge: { payment_id: 'pay_1', status: 'succeeded', payment_method: 'NGN_CARD', payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242' } } } });
  await run(`update checkouts set checked_at = now() - interval '1 hour' where order_id = $1`, [id]);
  await findPayments(b.tools);
  assert.equal(await statusOf(id), 'paid');
  assert.deepEqual(await run('select customer_id, brand, last4 from saved_cards where chat_id = $1', [b.chat]), [{ customer_id: 'cust_new', brand: 'visa', last4: '4242' }]);
  assert.deepEqual(said.slice(1).map((s) => s.text), ['Your payment is confirmed, thank you.', 'Your Visa ending 4242 is saved with Bachs. Next time, just say yes here to pay. To take it off, say “remove my card”.']);
});

test('a card paid on the ordinary page is never kept', async () => {
  const { run, askBachs } = await load();
  const b = await buyer({ card: false });
  const id = await b.sell();
  pages.set(`chk_${id}`, { ...pages.get(`chk_${id}`)!, status: 'completed', payment_status: 'succeeded', customer: { id: 'cust_x' }, charge: { payment_id: 'pay_1', status: 'succeeded', payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242' } } } });
  await askBachs(`chk_${id}`);
  assert.equal(await statusOf(id), 'paid');
  assert.equal((await run('select 1 from saved_cards where chat_id = $1', [b.chat])).length, 0);
});

test('a yes in the chat pays that order, for the amount in the question, and the seller pays the charge', async () => {
  const { run } = await load();
  const b = await buyer();
  const id = await b.sell();
  assert.equal(said[0].text, 'All set.\n\nWhite sneakers, size 43\nTo Yaba.\n\nSay yes and we take ₦22,500 from your Visa ending 4242. Something to change? Just say so.');
  assert.deepEqual(buttons(said[0]), [{ text: 'Yes, pay ₦22,500', callback_data: `card:${id}` }, { text: 'Pay another way', callback_data: `ways:${id}` }]);
  await b.write('Yes please');
  assert.deepEqual(posts, [{ customer: b.customer, amount: '22500.00', currency: 'NGN', reference: `${id}:card`, description: 'Order 1001', metadata: { order_id: id, order_number: '1001' }, key: `order_${id}_card` }]);
  assert.equal(await statusOf(id), 'paid');
  assert.deepEqual(said.slice(1).map((s) => s.text), ['Your payment is confirmed, thank you.']);
  assert.equal(b.prompts.length, 1, 'the model only says thank you; it never sees the yes');
  assert.deepEqual(await run('select o.payment_charge, k.amount, k.method from orders o join checkouts k on k.order_id = o.id where o.id = $1', [id]), [{ payment_charge: 450, amount: 22500, method: 'NGN_CARD' }]);
});

test('two yeses, a yes and a tap, or two taps at once charge once', async () => {
  const b = await buyer();
  const id = await b.sell();
  await Promise.all([b.write('yes'), b.tap(`card:${id}`), b.tap(`card:${id}`)]);
  await b.write('yes');
  await b.tap(`card:${id}`);
  assert.equal(posts.length, 1);
  assert.equal(charges.size > 0 && [...charges.values()].filter((c) => c.reference === `${id}:card`).length, 1);
  assert.equal(await statusOf(id), 'paid');
});

test('only a plain yes is a yes', async () => {
  const { isYes } = await load();
  for (const y of ['yes', 'Yes!', 'YES 👍', 'yes o', 'oya pay', 'yeah, go ahead', 'ok yes please', 'abeg use my card', 'pay with my saved card', 'yep do it']) assert.ok(isYes(y), y);
  for (const no of ['ok', 'okay', 'sure', 'yes?', 'yes but make it 44', 'yes, 2', 'no', "don't pay", 'yes i want to see it', 'pay tomorrow', 'yesterday', 'use another card', '👍', '', 'yes no', 'pay my money back', 'yes when it comes']) assert.ok(!isYes(no), no);
});

test('a yes to something else never pays', async () => {
  const { run, sayToBuyer, answer } = await load();
  const b = await buyer();
  const id = await b.sell();
  const asked = said[0].id;
  // Written before the question reached them, though it comes in after.
  await b.write('yes', {}, asked - 1);
  assert.equal(posts.length, 0, 'an answer to an older message');
  const c = await buyer();
  const two = await c.sell();
  await sayToBuyer(c.chat, 'Shall we also add a box?');
  await c.write('yes');
  assert.equal(posts.length, 0, 'the last thing we asked was something else');
  const d = await buyer();
  const three = await d.sell();
  await run(`insert into messages (chat_id, who, body, outside_id) values ($1, 'buyer', 'make it 44', $2)`, [d.chat, String(++at)]);
  await d.write('yes');
  assert.equal(posts.length, 0, 'a yes together with a change');
  const e = await buyer();
  const four = await e.sell();
  await e.write('yes', { forward_origin: { type: 'user' } });
  assert.equal(posts.length, 0, "somebody else's yes, sent on");
  const f = await buyer();
  const five = await f.sell();
  await run('update chats set taken_over = true where id = $1', [f.chat]);
  await f.write('yes');
  assert.equal(posts.length, 0, 'the owner is in the chat, so it may be a yes to them');
  await answer(f.chat, f.tools);
  for (const o of [id, two, three, four, five]) assert.equal(await statusOf(o), 'waiting');
});

test('nobody else can use the card: not another person, and not the same person at another shop', async () => {
  const b = await buyer();
  const id = await b.sell();
  await b.tap(`card:${id}`, 999);
  await b.tap(`ways:${id}`, 999);
  assert.equal(posts.length, 0);
  assert.equal(await statusOf(id), 'waiting');
  said = [];
  const other = await buyer({ card: false, person: b.person });
  const there = await other.sell();
  assert.match(said[0].text!, /Transfer ₦22,843/);
  await other.write('yes');
  await other.tap(`card:${there}`);
  assert.equal(posts.length, 0);
});

test('a yes is for the order, the amount and the card that were in the question', async () => {
  const { run } = await load();
  const b = await buyer();
  const id = await b.sell();
  await run('update orders set delivery = 9000 where id = $1', [id]);
  await b.write('yes');
  assert.equal(posts.length, 0, 'the amount changed');
  const c = await buyer();
  const two = await c.sell();
  await run(`update saved_cards set customer_id = 'cust_other', last4 = '1111' where chat_id = $1`, [c.chat]);
  await c.tap(`card:${two}`);
  assert.equal(posts.length, 0, 'the card changed');
  const d = await buyer();
  const old = await d.sell();
  const { releaseUnpaid } = await import('../lib/shop-data');
  await releaseUnpaid(run, d.chat);
  const now = await d.sell('44');
  await d.tap(`card:${old}`);
  assert.equal(posts.length, 0, 'the button of an order they changed');
  await d.write('yes');
  assert.deepEqual(posts.map((p) => p.reference), [`${now}:card`]);
});

test('when the bank says no or wants a code, nothing is taken and the other ways to pay come at once', async () => {
  const { run } = await load();
  const b = await buyer();
  const id = await b.sell();
  bank = 'failed';
  await b.write('yes');
  assert.equal(await statusOf(id), 'waiting');
  assert.equal(said.length, 2);
  assert.match(said[1].text!, /^Your card did not go through, and nothing was taken\. Please pay here instead, where your bank can ask you for a code if it needs one\.\n\nWhite sneakers, size 43\n[^]*Transfer ₦22,843 to\n/);
  assert.ok(buttons(said[1]).some((x) => x.web_app));
  await b.write('yes');
  await b.tap(`card:${id}`);
  assert.equal(posts.length, 1, 'a refused card is not tried again for this order');
  assert.equal((await run('select 1 from saved_cards where chat_id = $1', [b.chat])).length, 1, 'once can be an empty account');
  const { releaseUnpaid } = await import('../lib/shop-data');
  await releaseUnpaid(run, b.chat);
  await b.sell();
  await b.write('yes');
  assert.equal(posts.length, 2);
  assert.equal((await run('select 1 from saved_cards where chat_id = $1', [b.chat])).length, 0, 'twice in a row, and it is forgotten');
});

test('a card that Bachs no longer has is forgotten, and the buyer pays another way', async () => {
  const { run } = await load();
  const b = await buyer();
  const id = await b.sell();
  bank = 'gone';
  await b.tap(`card:${id}`);
  assert.match(said.at(-1)!.text!, /nothing was taken[^]*Transfer ₦22,843/);
  assert.equal((await run('select 1 from saved_cards where chat_id = $1', [b.chat])).length, 0);
});

test('when the answer to a charge gets lost, the charge is found and not made again', async () => {
  const b = await buyer();
  const id = await b.sell();
  bank = 'lost answer';
  await b.write('yes');
  assert.equal([...charges.values()].filter((c) => c.reference === `${id}:card`).length, 1);
  assert.equal(await statusOf(id), 'paid');
});

test('while Bachs is down nobody is told a wrong thing, and it is finished later without a second yes', async () => {
  const { run, takeFromCard, claimYes, findPayments, sayToBuyer } = await load();
  const b = await buyer();
  const id = await b.sell();
  bank = 'down';
  assert.equal(await claimYes(id, b.chat), true);
  assert.equal(await takeFromCard(id, 1, 1), 'working');
  assert.equal(await statusOf(id), 'waiting');
  // Another order in the meantime must not ask for a yes to the same money.
  await sayToBuyer(b.chat, 'One moment');
  bank = 'succeeded';
  await run(`update checkouts set checked_at = now() - interval '1 hour' where order_id = $1`, [id]);
  await findPayments(b.tools);
  assert.equal(await statusOf(id), 'paid');
  assert.equal([...charges.values()].filter((c) => c.reference === `${id}:card`).length, 1);

  const c = await buyer();
  const two = await c.sell();
  bank = 'down';
  await claimYes(two, c.chat);
  await takeFromCard(two, 0, 1);
  bank = 'succeeded';
  const before = posts.length;
  await run(`update checkouts set checked_at = now() - interval '1 hour', yes_at = now() - interval '1 hour' where order_id = $1 and way = 'card'`, [two]);
  await findPayments(c.tools);
  assert.equal(posts.length, before, 'an old yes is not charged long after');
  assert.match(said.at(-1)!.text!, /nothing was taken[^]*Transfer/);
});

test('a slow bank keeps the goods aside, asks for no second yes, and pays when it answers', async () => {
  const { run, claimYes, takeFromCard, findPayments } = await load();
  const { POST } = await import('../app/api/bachs/route');
  const b = await buyer();
  const id = await b.sell();
  await run(`update orders set hold_until = now() + interval '1 minute' where id = $1`, [id]);
  bank = 'processing';
  await claimYes(id, b.chat);
  assert.equal(await takeFromCard(id, 1, 1), 'working');
  assert.equal((await run(`select 1 from orders where id = $1 and hold_until > now() + interval '20 minutes'`, [id])).length, 1);
  const { releaseUnpaid } = await import('../lib/shop-data');
  await releaseUnpaid(run, b.chat);
  said = [];
  const next = await b.sell('44');
  assert.match(said[0].text!, /Transfer ₦22,843/, 'the second order is not asked from the card');
  const [k] = await run<{ outside_id: string }>(`select outside_id from checkouts where order_id = $1 and way = 'card'`, [id]);
  Object.assign(charges.get(k.outside_id)!, { status: 'succeeded' });
  const raw = JSON.stringify({ type: 'collection.succeeded', data: { checkout_id: null, charge_id: k.outside_id } });
  const t = Math.floor(Date.now() / 1000);
  // Without the site running there is nowhere to send the thanks, so only the money is looked at here.
  await POST(new Request('http://x', { method: 'POST', body: raw, headers: { 'x-bachs-signature-v2': `t=${t},v1=${createHmac('sha256', 'whsec_fake').update(`${t}.${raw}`).digest('hex')}` } })).catch(() => {});
  assert.equal(await statusOf(next), 'paid', 'the same money for the size they want now');
  await findPayments(b.tools);
  assert.equal(posts.length, 1);
});

test('someone who pays by transfer and says yes too gets the second one back', async () => {
  const { run, askBachs } = await load();
  const b = await buyer();
  const id = await b.sell();
  const { waysToPay } = await load();
  await waysToPay(id);
  pages.set(`chk_${id}:transfer`, { ...pages.get(`chk_${id}:transfer`)!, status: 'completed', payment_status: 'succeeded', charge: { payment_id: 'pay_t', status: 'succeeded' } });
  bank = 'processing';
  const { claimYes, takeFromCard, finishCard } = await load();
  await claimYes(id, b.chat);
  await takeFromCard(id, 0, 1);
  await askBachs(`chk_${id}:transfer`);
  assert.equal(await statusOf(id), 'paid');
  const [k] = await run<{ outside_id: string }>(`select outside_id from checkouts where order_id = $1 and way = 'card'`, [id]);
  Object.assign(charges.get(k.outside_id)!, { status: 'succeeded' });
  await finishCard(b.chat, id);
  assert.match(said.at(-1)!.text!, /was paid already, and another ₦22,500 has come in for it\. We are sending that back/);
  assert.equal(refunds.length, 1);
});

test('they can pay another way, by button or in words, and then a yes does not charge the card', async () => {
  const b = await buyer();
  const id = await b.sell();
  await b.tap(`ways:${id}`);
  assert.match(said.at(-1)!.text!, /^No problem, pay how you like\.\n\n[^]*Transfer ₦22,843/);
  await b.write('yes');
  await b.tap(`card:${id}`);
  assert.equal(posts.length, 0);
  const c = await buyer();
  await c.sell();
  await c.write('i will do a transfer instead');
  assert.match(said.at(-1)!.text!, /Transfer ₦22,843/);
  await c.write('yes');
  assert.equal(posts.length, 0);
});

test('a card is removed when they ask, and the old question stops working', async () => {
  const { run } = await load();
  const b = await buyer();
  const id = await b.sell();
  await b.write('please remove my card');
  assert.equal((await run('select 1 from saved_cards where chat_id = $1', [b.chat])).length, 0);
  assert.match(said.at(-1)!.text!, /^Done\. Your Visa ending 4242 is no longer saved here\.\n\n[^]*Transfer ₦22,843/);
  await b.write('yes');
  await b.tap(`card:${id}`);
  assert.equal(posts.length, 0);
});

test('above the most for one day, they type the card', async () => {
  const { run, CARD_MOST_A_DAY } = await load();
  assert.equal(CARD_MOST_A_DAY, 100_000);
  const b = await buyer();
  await run('update items set price = 60000 where id = $1', [b.item]);
  await b.sell('43', 60000);
  await b.write('yes');
  assert.equal(posts.length, 1);
  said = [];
  await b.sell('44', 60000);
  assert.match(said[0].text!, /Transfer/);
});

test('if Bachs would add its fee to what the buyer pays, saved cards are off', async () => {
  fee = 'customer_pays';
  const b = await buyer();
  await b.sell();
  assert.match(said[0].text!, /Transfer/);
  const c = await buyer({ card: false });
  await c.sell();
  assert.equal(buttons(said[1]).length, 2);
});

test('the model knows about the saved card, and cannot say that it was charged or removed', async () => {
  const { buyerPrompt } = await import('../lib/agent/prompt');
  const { check, tidy } = await import('../lib/agent/rules');
  const b = await buyer();
  await b.sell();
  await b.write('is it original?');
  assert.match(b.prompts[0], /this buyer has a Visa ending 4242 saved/);
  assert.match(b.prompts[0], /NOT PAID, waiting for their yes to the saved card/);
  const v = { shop: { name: 'Z', sells: [], place: '', voice: 'friendly', elsewhere: '', pickup: true }, items: [], areas: [], lessons: [], asked: [], orders: [], waits: [], haggle: {}, draft: null, card: null, talk: [{ who: 'buyer', body: 'hi', shown: [] }] } as unknown as View;
  assert.match(buyerPrompt(v, 'today'), /they have none saved here/);
  assert.ok(check(v, { reply: 'We have charged your card.' }).some((x) => /not been charged/.test(x)));
  assert.ok(check(v, { reply: 'Your card has been removed.' }).some((x) => /no card of theirs/.test(x)));
  assert.equal(check(v, { reply: 'Your card has not been charged.' }).length, 0);
  assert.equal(tidy(v, { reply: 'ok', remove_card: true }).remove_card, false);
  const mine = (body: string) => tidy({ ...v, card: { brand: 'visa', last4: '4242' }, talk: [{ who: 'buyer', body, shown: [] }] }, { reply: 'ok' }).remove_card;
  for (const yes of ['remove my card', 'abeg comot my card', 'delete that saved card']) assert.equal(mine(yes), true, yes);
  for (const no of ['how do i remove my card', 'remove the gift card', 'is my card safe']) assert.equal(mine(no), false, no);
});
