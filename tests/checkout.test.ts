import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import type { Answered } from '../lib/agent/rules';
import type { Choice } from '../lib/checkout';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-checkout-'));
process.env.TELEGRAM_BOT_TOKEN = 'fake';
process.env.SITE_URL = 'https://ahia.example/';
process.env.BACHS_SECRET_KEY = '';
type Sent = { chat_id: string; text: string; reply_markup?: { inline_keyboard: { text: string; web_app?: { url: string } }[][] } };
const sent: Sent[] = [];
const fake = createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (b) => parts.push(b)).on('end', () => {
    if (req.url!.endsWith('/sendMessage')) sent.push(JSON.parse(Buffer.concat(parts).toString()));
    res.end(JSON.stringify({ ok: true, result: {} }));
  });
});
before(async () => {
  await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
  process.env.TELEGRAM_API = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
});
after(() => fake.close());
const load = async () => ({
  ...(await import('../lib/db')), ...(await import('../lib/agent/answer')), ...(await import('../lib/telegram')), ...(await import('../lib/checkout')), ...(await import('../lib/order-moves')),
  ...(await import('../lib/payments')), ...(await import('../lib/chances')),
});

let n = 0;
let update = 500_000;
/** A shop that delivers to two zones and has two pickup places, and a buyer who wants one pair. */
async function sale(more: { pickup?: boolean; from?: number } = {}) {
  const { run, receive, answer } = await load();
  const from = more.from ?? 99_000 + ++n;
  const slug = `chk-${++n}`;
  const [o] = await run<{ id: string }>('insert into owners (phone) values ($1) returning id', [slug]);
  const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, sells, place, state, pickup, opened_at) values ($1, $2, 'Ziva', '{Shoes}', 'D-Line', 'Rivers', $3, now()) returning id`, [o.id, slug, more.pickup ?? true]);
  const [i] = await run<{ id: string }>(`insert into items (shop_id, name, price, lowest) values ($1, 'White sneakers', 20000, 15000) returning id`, [s.id]);
  await run(`insert into stock values ($1, '43', 0, 9)`, [i.id]);
  const zones = await run<{ id: string; area: string }>(`insert into delivery_areas (shop_id, area, charge, lowest) values ($1, 'GRA, Rumuola', 3000, 2000), ($1, 'Eleme, Onne', 7000, null) returning id, area`, [s.id]);
  if (more.pickup !== false) await run(`insert into pickup_places (shop_id, name, address) values ($1, 'D-Line shop', '4 Kaduna Street'), ($1, 'Mile 3 market', 'Line B, shop 12')`, [s.id]);
  const write = (text: string) => receive({ update_id: ++update, message: { message_id: ++update, from: { id: from, first_name: 'Bisi' }, chat: { id: from, type: 'private' }, text } });
  await write(`/start ${slug}`);
  const [c] = await run<{ id: string }>('select id from chats where shop_id = $1 and app_user = $2', [s.id, String(from)]);
  const say = async (text: string, out: Partial<Answered>) => {
    const prompts: string[] = [];
    await write(text);
    await answer(c.id, { pause: 0, ask: async (p) => { prompts.push(p); return { reply: 'Okay.', ...out }; } });
    return prompts;
  };
  const order = { items: [{ id: i.id.slice(0, 8), option: '43', qty: 1, unit_price: 20000 }] };
  const last = () => sent.filter((m) => m.chat_id === String(from)).at(-1)!;
  const gra = zones.find((z) => z.area.startsWith('GRA'))!.id;
  const left = async () => (await run<{ left_count: number }>('select left_count from stock where item_id = $1', [i.id]))[0].left_count;
  return {
    id: s.id, chat: c.id, from, say, order, last, gra, left, zones, item: i.id,
    keyOf: () => last().reply_markup!.inline_keyboard[0][0].web_app!.url.split('/').at(-1)!,
    start: async (extra: object = {}) => { await say('the white one, size 43', { reply: 'All set.', order: { ...order, ...extra }, send_payment: true }); return last().reply_markup!.inline_keyboard[0][0].web_app!.url.split('/').at(-1)!; },
    home: (c2: Partial<Choice> = {}): Choice => ({ deliver: true, zone: gra, place: 'GRA', address: '5 Tombia Street', phone: '08030001111', useChance: true, ...c2 }),
    row: async (key: string) => (await run<Record<string, unknown> & { id: string; status: string }>('select * from orders where checkout_key = $1', [key]))[0],
  };
}

test('once the goods are settled, the chat sends one button and asks for nothing more', async () => {
  const s = await sale();
  const key = await s.start();
  assert.match(key, /^[\w-]{24}$/);
  const m = s.last();
  assert.deepEqual(m.reply_markup!.inline_keyboard, [[{ text: 'Check out', web_app: { url: `https://ahia.example/checkout/${key}` } }]], 'one button, so nobody pays twice');
  assert.match(m.text, /White sneakers, size 43\n₦20,000/);
  assert.doesNotMatch(m.text, /deliver|chance|rider|To,/i, 'the page shows the rest');
});

test('the switch starts off, and a buyer who named their area finds it on', async () => {
  const { checkoutOf } = await load();
  const c = (await checkoutOf(await (await sale()).start()))!;
  assert.deepEqual([c.stage, c.start.deliver, c.goods, c.pickups], ['choose', false, 20000, ['Pickup at D-Line shop', 'Pickup at Mile 3 market']]);
  const s = await sale();
  const told = (await checkoutOf(await s.start({ area: 'GRA', address: '5 Tombia Street', phone: '08030001111' })))!;
  assert.deepEqual([told.start.deliver, told.start.zone, told.start.address, told.start.phone], [true, s.gra, '5 Tombia Street', '08030001111']);
  const none = (await checkoutOf(await (await sale({ pickup: false })).start()))!;
  assert.deepEqual([none.start.deliver, none.pickups], [true, []], 'with nowhere to pick up, there is nothing to switch');
  assert.equal(JSON.stringify(c).includes('15000'), false, 'the shop’s lowest price never reaches the buyer’s phone');
});

test('delivery on: one total with the delivery in it, at the price in the records', async () => {
  const { checkoutOf, payFor, practicePay } = await load();
  const s = await sale();
  const key = await s.start();
  assert.ok('error' in await payFor(key, s.home({ phone: '0803' })));
  assert.ok('error' in await payFor(key, s.home({ address: '' })));
  assert.ok('error' in await payFor(key, s.home({ place: 'Lekki' })), 'a place that is not in the zone');
  assert.ok('error' in await payFor(key, s.home({ zone: '00000000-0000-0000-0000-000000000000' })), 'a zone of another shop');
  assert.deepEqual(await payFor(key, s.home({ receiver: 'Mama Ngozi' })), { key, ways: null });
  const o = await s.row(key);
  assert.deepEqual([o.area, o.address, o.delivery, o.delivery_full, o.chance, o.gift], ['GRA, Rumuola', 'for Mama Ngozi, 5 Tombia Street, GRA', 2000, 3000, true, true]);
  assert.equal(await practicePay(key), s.chat);
  const paid = (await checkoutOf(key))!;
  assert.deepEqual([paid.stage, paid.total, paid.start.address, paid.start.phone], ['paid', 22000, undefined, ''], 'a paid page shows no address to whoever opens an old link');
});

test('delivery off: a pickup place, and nothing to pay for delivery', async () => {
  const { payFor } = await load();
  const s = await sale();
  const key = await s.start();
  assert.ok('error' in await payFor(key, { deliver: false, phone: '08030001111' }), 'they have to pick the place');
  assert.ok(!('error' in await payFor(key, { deliver: false, pickup: 'Pickup at Mile 3 market', phone: '08030001111' })));
  const o = await s.row(key);
  assert.deepEqual([o.area, o.address, o.delivery, o.chance], ['Pickup', 'Mile 3 market, Line B, shop 12', 0, false]);
});

test('another choice after an account was made opens a new order, and the old button leads there', async () => {
  const { all, checkoutOf, payFor, run } = await load();
  const s = await sale();
  const key = await s.start();
  await payFor(key, s.home({ useChance: false }));
  const old = await s.row(key);
  await all((q) => q(`insert into checkouts (order_id, way, minutes) values ($1, 'transfer', 30)`, [old.id]));
  assert.deepEqual(await payFor(key, s.home({ useChance: false })), { key, ways: null }, 'the same choice keeps the same account');
  const r = await payFor(key, { deliver: false, pickup: 'Pickup at D-Line shop', phone: '08030001111' });
  assert.ok('key' in r && r.key !== key);
  assert.deepEqual([(await s.row(key)).status, (await s.row(key)).delivery, (await s.row(r.key)).delivery, await s.left()], ['cancelled', 3000, 0, 8], 'the old total is never changed, and one pair is held, not two');
  assert.equal((await checkoutOf(key))!.key, r.key);
  await run(`update orders set hold_until = now() - interval '1 minute' where id = $1`, [(await s.row(r.key)).id]);
  assert.equal((await checkoutOf(r.key))!.stage, 'over');
  assert.ok('error' in await payFor(r.key, s.home()), 'nobody pays for goods that went back on the shelf');
});

test('what was chosen on the page stays when the chat goes on', async () => {
  const { payFor } = await load();
  const s = await sale();
  const key = await s.start({ area: 'GRA', address: '9 Old Road', phone: '08030009999' });
  await payFor(key, s.home());
  const [first] = await s.say('hello', {});
  assert.ok(first.includes('5 Tombia Street, GRA') && !/Order so far: .*9 Old Road/.test(first), 'the chat no longer knows the older address');
  await s.say('thank you', { reply: 'You are welcome.', order: { ...s.order, area: 'GRA, Rumuola', address: '5 Tombia Street, GRA', phone: '08030001111' } });
  assert.deepEqual([(await s.row(key)).address, (await s.row(key)).status], ['5 Tombia Street, GRA', 'waiting']);
});

test('with the low prices used up, the page offers more only where that helps', async () => {
  const { buyMore, checkoutOf, payFor, practicePay } = await load();
  const s = await sale();
  let key = '';
  for (let i = 0; i < 3; i++) {
    key = await s.start();
    await payFor(key, s.home());
    await practicePay(key);
    await s.say('one more pair please, same size', { reply: 'Sure.' });
  }
  key = await s.start();
  const c = (await checkoutOf(key))!;
  assert.deepEqual([c.chances.left, c.zones.find((z) => z.id === s.gra)!.more, c.zones.find((z) => z.id !== s.gra)!.more, c.plan], [0, 2000, null, { price: 1500, adds: 7 }]);
  await payFor(key, s.home());
  assert.equal((await s.row(key)).delivery, 3000, 'asking for a low price that is used up changes nothing');
  assert.deepEqual(await buyMore(key), { url: null });
  assert.equal((await checkoutOf(key))!.chances.left, 7);
  await payFor(key, s.home());
  const o = await s.row(key);
  assert.deepEqual([o.delivery, o.plan_id !== null], [2000, true]);
  assert.ok('error' in await buyMore(key), 'nobody buys it twice');
});

test('a link nobody was given opens nothing', async () => {
  const { checkoutOf, payFor } = await load();
  for (const key of ['', 'x', 'a'.repeat(24), "' or 1=1 --"]) assert.equal(await checkoutOf(key), null);
  assert.ok('error' in await payFor('a'.repeat(24), { deliver: true, phone: '' }));
});

test('a buyer who refuses at the door leaves the delivery money with the rider; the wrong item gives all of it back', async () => {
  const { chancesFor, payFor, practicePay, refundOrder, refuseOrder, run, sendOn } = await load();
  const way = async (whose: 'buyer' | 'shop') => {
    const s = await sale();
    const key = await s.start();
    await payFor(key, s.home());
    await practicePay(key);
    const { id } = await s.row(key);
    assert.equal(await refuseOrder(s.id, id, whose, true), false, 'it has not left yet');
    await run(`update orders set status = 'packed' where id = $1`, [id]);
    await sendOn(s.id, id, 'on_the_way');
    assert.equal(await refuseOrder(s.id, id, whose, true), true);
    assert.equal(await refuseOrder(s.id, id, whose, true), false, 'the goods go back on the shelf once');
    assert.deepEqual([(await s.row(key)).status, await s.left()], ['refund_asked', 9], 'the seller still decides about the goods money');
    await (await refundOrder(s.id, id))!();
    const { chances } = await chancesFor(s.chat, s.id, { app: 'tg', app_user: String(s.from) });
    return [s.last().text.replace(/order \d+/, 'order N'), chances.used];
  };
  assert.deepEqual(await way('buyer'), ['We have sent back ₦20,000 for your order N. The ₦2,000 for delivery went to the rider, who made the trip.', 1]);
  assert.deepEqual(await way('shop'), ['We have sent back ₦22,000 for your order N.', 0]);
});

test('the ready zones name each place once, and only inside their own state', async () => {
  const { placesOf, READY_ZONES, readyFor } = await import('../lib/zones');
  const { STATES } = await import('../lib/delivery');
  const { findArea } = await import('../lib/agent/rules');
  assert.deepEqual(Object.keys(READY_ZONES), ['Rivers', 'Lagos', 'Abuja (FCT)']);
  for (const [state, zones] of Object.entries(READY_ZONES)) {
    assert.ok((STATES as readonly string[]).includes(state), `${state} is how the delivery page spells it`);
    const places = zones.flatMap(placesOf).map((p) => p.toLowerCase());
    assert.equal(new Set(places).size, places.length, `a place in ${state} stands in two zones`);
    for (const z of zones) assert.ok(z.length <= 120 && !/\d{3}|₦/.test(z), 'no price is ours to give');
    const areas = zones.map((area) => ({ id: area, area, courier: '', charge: 1, lowest: null, takes: '' }));
    for (const z of zones) for (const p of placesOf(z)) assert.equal(findArea({ areas }, p)?.area, z, p);
  }
  const two = ['Old GRA', 'GRA, Rumuola'].map((area) => ({ id: area, area, courier: '', charge: 1, lowest: null, takes: '' }));
  assert.equal(findArea({ areas: two }, 'GRA')?.area, 'GRA, Rumuola');
  assert.doesNotMatch(JSON.stringify(READY_ZONES), /Agbara|Mararaba/, 'those are in Ogun and Nasarawa');
  assert.deepEqual(readyFor('Rivers', ['GRA']).some((z) => z.includes('GRA')), false, 'a zone they have is not offered again');
  assert.deepEqual(readyFor('Kano', []), []);
});
