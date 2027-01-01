import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import type { Answered, View } from '../lib/agent/rules';
import type { OwnerAnswer } from '../lib/owner/rules';

process.env.AHIA_TEST = '1';
process.env.AHIA_TEST_DATA = mkdtempSync(path.join(tmpdir(), 'ahia-delivery-'));
process.env.TELEGRAM_BOT_TOKEN = 'fake';
type Sent = { chat_id: string; text: string; reply_markup?: { inline_keyboard: { text: string; callback_data?: string }[][] } };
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
  ...(await import('../lib/db')), ...(await import('../lib/agent/answer')), ...(await import('../lib/telegram')), ...(await import('../lib/ready')), ...(await import('../lib/leavers')),
  ...(await import('../lib/saved')), ...(await import('../lib/order-moves')), ...(await import('../lib/payments')), ...(await import('../lib/chances')), ...(await import('../lib/owner/news')), ...(await import('../lib/riders')), ...(await import('../lib/owner/chat')),
});
/** 10 in the morning in Lagos, today, so the tests give the same answer at any hour. */
const TEN = () => { const d = new Date(); d.setUTCHours(9, 0, 0, 0); return d; };
const NIGHT = () => { const d = new Date(); d.setUTCHours(1, 0, 0, 0); return d; };

let n = 0;
// Test files can share one database, and a person is with one shop at a time. So the buyers here are nobody else's.
let update = 0;
/** A shop whose rider asks ₦3,000 to Lekki and takes ₦2,000, and a buyer on Telegram. */
async function shop() {
  const { run, receive, answer, newLink } = await load();
  const at = 7000 + 10 * ++n;
  const [o] = await run<{ id: string }>('insert into owners (phone) values ($1) returning id', [`d${n}`]);
  const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, sells, place, opened_at) values ($1, $2, 'Ziva', '{Shoes}', 'Yaba', now()) returning id`, [o.id, `del-${n}`]);
  const [i] = await run<{ id: string }>(`insert into items (shop_id, name, price, lowest) values ($1, 'White sneakers', 20000, 15000) returning id`, [s.id]);
  await run(`insert into stock values ($1, '43', 0, 9)`, [i.id]);
  const [r] = await run<{ id: string }>(`insert into riders (shop_id, name) values ($1, 'Kunle') returning id`, [s.id]);
  await run(`insert into delivery_areas (shop_id, area, charge, lowest) values ($1, 'Lekki', 3000, 2000), ($1, 'Ajah', 4000, 3000), ($1, 'Yaba', 1500, null)`, [s.id]);
  const write = (from: number, text: string) => receive({ update_id: ++update, message: { message_id: ++update, from: { id: from, first_name: 'Bisi' }, chat: { id: from, type: 'private' }, text } });
  await write(at, `/start ${await newLink(o.id)}`);
  const buyer = async (from: number) => {
    await write(from, `/start del-${n}`);
    const [c] = await run<{ id: string }>('select id from chats where shop_id = $1 and app_user = $2', [s.id, String(from)]);
    return {
      id: c.id, from,
      /** Writes, and a pretend model gives these answers in turn. Returns what the model was told. */
      say: async (text: string, ...answers: Partial<Answered>[]) => {
        const prompts: string[] = [];
        await write(from, text);
        await answer(c.id, { pause: 0, ask: async (p) => { prompts.push(p); return { reply: 'Okay.', ...answers[Math.min(prompts.length, answers.length) - 1] }; } });
        return prompts;
      },
      last: () => sent.filter((m) => m.chat_id === String(from)).at(-1)!,
      heard: () => sent.filter((m) => m.chat_id === String(from)).length,
    };
  };
  return {
    id: s.id, owner: o.id, rider: r.id, write, code: i.id.slice(0, 8), buyer, told: () => sent.filter((m) => m.chat_id === String(at)).map((m) => m.text),
    order: (area = 'Lekki', more: object = {}) => ({ items: [{ id: i.id.slice(0, 8), option: '43', qty: 1, unit_price: 20000 }], area, address: '5 Admiralty Way', phone: '08030001111', ...more }),
    ownerSays: async (text: string, a: Partial<OwnerAnswer>) => {
      const { answerOwner } = await load();
      await write(at, text);
      await answerOwner(o.id, { pause: 0, ask: async () => ({ reply: '', ...a }) });
      return sent.filter((m) => m.chat_id === String(at)).at(-1)!.text;
    },
    tap: (from: number, data: string) => receive({ update_id: ++update, callback_query: { id: 'q', from: { id: from }, data } }),
  };
}
type Shop = Awaited<ReturnType<typeof shop>>;
type Buyer = Awaited<ReturnType<Shop['buyer']>>;
/** Buys the sneakers, pays, and the seller packs them. */
async function packed(s: Shop, b: Buyer, more: object = {}) {
  const { run, confirmPayment, sendOn } = await load();
  await b.say('43, deliver to Lekki', { reply: TWO_PRICES, order: s.order('Lekki', more) });
  await b.say('no, keep my chance', { reply: 'All set.', order: s.order('Lekki', { ...more, use_chance: false }), send_payment: true });
  const [o] = await run<{ id: string; number: number }>(`select id, number from orders where chat_id = $1 and status = 'waiting'`, [b.id]);
  await confirmPayment(o.id);
  await b.say('ok', { reply: 'We have your payment, thank you.' });
  const tell = await sendOn(s.id, o.id, 'packed');
  await tell!();
  const row = async () => (await run<{ status: string; ready_at: Date | null; ready_note: string; held_at: Date | null; ready_times: number }>('select * from orders where id = $1', [o.id]))[0];
  return { ...o, row, later: (hours: number) => run(`update orders set ready_asked_at = ready_asked_at - make_interval(hours => $2), ready_again_at = ready_again_at - make_interval(hours => $2) where id = $1`, [o.id, hours]) };
}

test('a chance is one delivery at the rider’s lowest price, and nothing in between', async () => {
  const { chancesLeft, lowOf, planAdds, planHelps, withChance } = await import('../lib/delivery');
  const a = { id: '', area: 'Lekki', courier: '', charge: 4000, lowest: 3000, takes: '' };
  const c = (used: number, extra = 0, plan: 'can' | 'paid' | null = null, month = used) => ({ used, month, extra, plan });
  assert.deepEqual([0, 1, 2, 3].map((used) => withChance(a, c(used))), [3000, 3000, 3000, null]);
  assert.equal(withChance(a, c(3, 7, 'paid')), 3000, 'a paid chance does the same');
  assert.deepEqual([chancesLeft(c(3, 7, 'paid')), chancesLeft(c(0, 7, 'paid')), chancesLeft(c(0, 4, 'paid', 9)), chancesLeft(c(0, 0, 'paid', 10))], [7, 10, 1, 0], 'ten a month in all, in every shop together');
  assert.deepEqual([planAdds(c(3)), planAdds(c(3, 0, 'can', 8))], [7, 2]);
  assert.deepEqual([lowOf({ ...a, lowest: null }), lowOf({ ...a, lowest: 4000 })], [null, null]);
  assert.deepEqual([planHelps(a, c(3, 0, 'can')), planHelps(a, c(2, 0, 'can')), planHelps({ ...a, lowest: null }, c(3, 0, 'can')), planHelps({ ...a, lowest: 3900 }, c(3, 0, 'can')), planHelps(a, c(3, 0, 'can', 9))], [true, false, false, false, false], 'nobody pays for chances that save them less than they cost');
});

const TWO_PRICES = 'Delivery to Lekki is ₦3,000, or ₦2,000 if you use 1 of your 3 chances this month. Use one?';
/** Buys one pair to an area and pays, with or without a chance. */
async function buys(s: Shop, b: Buyer, use_chance: boolean, area = 'Lekki', offer = TWO_PRICES) {
  const { run, confirmPayment } = await load();
  await b.say(`I want another 43 to ${area}`, { reply: offer, order: s.order(area, { address: '' }) });
  await b.say(use_chance ? 'yes use it' : 'no, keep my chance', { reply: 'All set.', order: s.order(area, { use_chance }), send_payment: true });
  const [o] = await run<{ id: string; delivery: number; delivery_full: number; chance: boolean; plan_id: string | null }>(`select * from orders where chat_id = $1 and status = 'waiting'`, [b.id]);
  await confirmPayment(o.id);
  await b.say('ok', { reply: 'We have your payment, thank you.' });
  return o;
}
test('a buyer sees both prices, and the lower one costs a chance only when they pay', async () => {
  const s = await shop();
  const { run, confirmPayment } = await load();
  const b = await s.buyer(88001);
  const first = await b.say('the sneakers in 43, deliver to Lekki', { reply: TWO_PRICES, order: s.order('Lekki', { address: '' }) });
  assert.match(first[0], /- Lekki: delivery ₦3,000, or ₦2,000 if they use one of the 3 chances they have left/);
  assert.match(first[0], /- Yaba: delivery ₦1,500, fixed, no discount/);
  await b.say('yes. 5 Admiralty Way 08030001111', { reply: 'All set.', order: s.order('Lekki', { use_chance: true }), send_payment: true });
  const [o] = await run<{ id: string; delivery: number; delivery_full: number; chance: boolean }>('select * from orders where chat_id = $1', [b.id]);
  assert.deepEqual([o.delivery, o.delivery_full, o.chance], [2000, 3000, true]);
  assert.match(b.last().text, /Goods ₦20,000\nDelivery ₦2,000/);
  assert.match((await b.say('wait', {}))[0], /one of the 3 chances/, 'nothing is used up until they pay');
  await confirmPayment(o.id);
  assert.match((await b.say('thanks', { reply: 'We have your payment, thank you.' }))[0], /one of the 2 chances/);
  await run(`update orders set status = 'refunded' where id = $1`, [o.id]);
  assert.match((await b.say('hi', {}))[0], /one of the 3 chances/, 'the chance goes back with the money');
  await run(`update orders set status = 'delivered', paid_at = paid_at - interval '32 days' where id = $1`, [o.id]);
  assert.match((await b.say('hi again', {}))[0], /one of the 3 chances/, 'a new month');
});

test('nobody spends a chance they were not asked about, and no other delivery price exists', async () => {
  const s = await shop();
  const { run } = await load();
  const b = await s.buyer(88002);
  const silent = await b.say('43 to Lekki, 5 Admiralty Way 08030001111', { reply: 'All set.', order: s.order('Lekki', { use_chance: false }), send_payment: true }, { reply: TWO_PRICES, order: s.order() });
  assert.match(silent[1], /ask first whether they want to use one of their chances, which makes delivery ₦2,000 instead of ₦3,000/);
  const between = await b.say('do 2,500', { reply: 'Delivery can be ₦2,500.' }, { reply: 'Delivery is ₦2,000 with a chance.' });
  assert.match(between[1], /delivery to Lekki is ₦3,000, or ₦2,000 with one of their chances, not ₦2,500/);
  await b.say('no, keep it for next time', { reply: 'All set.', order: s.order('Lekki', { use_chance: false }), send_payment: true });
  assert.deepEqual((await run<{ delivery: number; chance: boolean }>('select delivery, chance from orders where chat_id = $1', [b.id])), [{ delivery: 3000, chance: false }]);
  const fresh = await s.buyer(88003);
  await fresh.say('43 to Lekki', { reply: 'Delivery to Lekki is ₦3,000.', order: s.order() });
  await fresh.say('the delivery is too much', { reply: 'With a chance, delivery is ₦2,000. All set.', order: s.order(), send_payment: true });
  assert.deepEqual((await run<{ delivery: number }>('select delivery from orders where chat_id = $1', [fresh.id])), [{ delivery: 2000 }], 'asking for less is a yes to a chance');
});

test('bargaining over the goods never uses a delivery chance', async () => {
  const { tidy } = await import('../lib/agent/rules');
  const v = view({}, ['buyer', '43 to Lekki'], ['agent', 'The sneakers are ₦20,000. Is that fine?'], ['buyer', 'too much, last price?']);
  assert.equal(tidy(v, { reply: 'x', order: { area: 'Lekki' } }).order!.use_chance, undefined);
  v.talk.push({ who: 'buyer', body: 'the delivery is too much', shown: [] });
  assert.equal(tidy(v, { reply: 'x', order: { area: 'Lekki' } }).order!.use_chance, true);
});

test('after three chances the normal price stands, and more are offered only where they help', async () => {
  const s = await shop();
  const { run } = await load();
  const b = await s.buyer(88004);
  for (let i = 0; i < 3; i++) assert.equal((await buys(s, b, true)).delivery, 2000);
  const p = await b.say('another 43 to Lekki', { reply: 'Delivery to Lekki is ₦2,000.', order: s.order() }, { reply: 'Delivery to Lekki is ₦3,000.', order: s.order() });
  assert.match(p[0], /- Lekki: delivery ₦3,000\. They have used their 3 chances this month/);
  assert.match(p[1], /delivery to Lekki is ₦3,000, not ₦2,000/);
  await b.say('ah, reduce the delivery', { reply: 'Hmm.', order: s.order() });
  assert.equal(b.last().text, 'You have used your 3 delivery chances for this month, so delivery stays at ₦3,000. ₦1,500 makes it 10 a month, so you get 7 more for 30 days, in any shop on Ahia. With one, this delivery is ₦2,000. Do you want that?');
  await b.say('no thanks', { reply: 'No problem.' });
  await b.say('but reduce the delivery na', { reply: 'Delivery stays at ₦3,000.' });
  assert.equal(b.last().text, 'Delivery stays at ₦3,000.', 'it is offered once');
  await b.say('deliver to Yaba then', { reply: 'Delivery to Yaba is ₦1,500.', order: s.order('Yaba', { use_chance: true }), send_payment: true });
  assert.deepEqual((await run<{ delivery: number; chance: boolean }>(`select delivery, chance from orders where chat_id = $1 and status = 'waiting'`, [b.id])), [{ delivery: 1500, chance: false }]);
});

test('a subscriber has ten chances a month in all, paid for once and good in every shop', async () => {
  const s = await shop();
  const { run, settlePlan, planCounts } = await load();
  const b = await s.buyer(88005);
  for (let i = 0; i < 3; i++) await buys(s, b, true);
  await b.say('43 to Ajah', { reply: 'Delivery to Ajah is ₦4,000.', order: s.order('Ajah') });
  await b.say('reduce the delivery', { reply: 'Hmm.' });
  await b.say('ok', { reply: 'Okay.' });
  const button = b.last().reply_markup!.inline_keyboard[0][0];
  assert.equal(button.text, 'Pay ₦1,500');
  await (await s.tap(999, button.callback_data!))!();
  assert.doesNotMatch(b.last().text, /payment is in/, 'only the buyer can pay');
  await (await s.tap(88005, button.callback_data!))!();
  assert.match(b.last().text, /^Your payment is in, thank you\. You have 7 more delivery chances until \d+ \w+\./);
  assert.equal(await settlePlan(button.callback_data!.slice(5)), false, 'the same payment twice counts once');

  const o = await buys(s, b, true, 'Ajah', 'Delivery to Ajah is ₦4,000, or ₦3,000 with a chance. Use one?');
  assert.deepEqual([o.delivery, o.plan_id], [3000, button.callback_data!.slice(5)]);
  const other = await shop();
  const same = await other.buyer(88005);
  assert.match((await same.say('hello', {}))[0], /one of the 6 chances/, 'four used of ten, whatever the shop');
  assert.equal((await buys(other, same, true)).plan_id, null, 'the free ones go first');
  for (let i = 0; i < 5; i++) await buys(other, same, true);
  assert.match((await same.say('hello', {}))[0], /They have used their 10 chances this month/);
  await same.say('43 to Ajah', { reply: 'Delivery to Ajah is ₦4,000.', order: other.order('Ajah') });
  await same.say('reduce the delivery', { reply: 'Delivery stays at ₦4,000.' });
  assert.equal(same.last().text, 'Delivery stays at ₦4,000.', 'a second subscription is not sold in the same month');
  await run(`update chance_plans set ends_at = now() - interval '1 minute' where app_user = '88005'`);
  assert.match((await b.say('hello', {}))[0], /- Ajah: delivery ₦4,000\. They have used their 3 chances/);
  const counts = await planCounts();
  assert.ok(counts.offered >= 1 && counts.paid >= 1 && counts.yes >= counts.paid, JSON.stringify(counts));
});

test('the rider hears about a paid order at once, and gets the address only when the buyer is ready', async () => {
  const other = await shop();
  const s = await shop();
  const { run, riderLink, tellRiders, sendOn, refundOrder } = await load();
  const at = 7777;
  const heard = () => sent.filter((m) => m.chat_id === String(at)).map((m) => m.text);
  const b = await s.buyer(88031);
  const o = await packed(s, b);
  await tellRiders();
  assert.equal(heard().length, 0, 'not connected yet');
  const link = (await riderLink(s.id, s.rider))!;
  assert.equal(await riderLink(other.id, s.rider), null, 'only the seller’s own rider');
  await (await s.write(at, `/start ${link}`))!();
  assert.match(heard()[0], /^Hello Kunle\. You are connected as a rider for Ziva\./);
  await (await s.write(at, `/start ${link}`))!();
  assert.match(heard()[1], /was used already/);

  await Promise.all([tellRiders(), tellRiders()]);
  assert.equal(heard().length, 3);
  assert.match(heard()[2], new RegExp(`order ${o.number}\\. It is paid\\.\\nCollect at Yaba, going to Lekki\\. ₦3,000 for the trip\\.\\nPlease do not leave yet`));
  assert.doesNotMatch(heard()[2], /Admiralty|0803/, 'nobody is home yet');
  await b.say('not now, tomorrow', { reply: 'No problem.', receive: { order: o.number, now: false, when: 'tomorrow' } });
  await tellRiders();
  assert.equal(heard().length, 3);
  await b.say('I dey house now', { reply: 'Thank you.', receive: { order: o.number, now: true, when: '' } });
  await tellRiders();
  await tellRiders();
  assert.deepEqual(heard().slice(3), [`Order ${o.number} from Ziva can go now.\nTo 5 Admiralty Way, Bisi, 08030001111.`]);

  const off = await packed(s, await s.buyer(88032));
  await tellRiders();
  await refundOrder(s.id, off.id, 'They changed their mind');
  await tellRiders();
  assert.equal(heard().at(-1), `Order ${off.number} from Ziva is not going out any more. Please leave it.`);
  const anyway = await packed(s, await s.buyer(88033));
  await sendOn(s.id, anyway.id, 'on_the_way');
  await tellRiders();
  assert.match(heard().at(-1)!, /can go now/, 'the seller sent it anyway');
  await run(`update orders set test = false, rider_told_at = null, rider_go_at = null where id = $1`, [anyway.id]);
  const before = heard().length;
  await tellRiders();
  assert.equal(heard().length, before, 'real riders are not written to yet');
});

test('a buyer who does not want delivery picks one of the seller’s places, and sees it under the payment', async () => {
  const s = await shop();
  const { run, confirmPayment, sendOn } = await load();
  await run(`insert into pickup_places (shop_id, name, address) values ($1, 'Mile 1 shop', '12 Ikwerre Road'), ($1, 'Garrison', '3 Aba Road')`, [s.id]);
  const b = await s.buyer(88034);
  const vague = await b.say('43, I will pick it up', { reply: 'All set.', order: s.order('Pickup', { address: 'pickup' }), send_payment: true }, { reply: 'Mile 1 shop or Garrison?' });
  assert.match(vague[0], /- Pickup at Mile 1 shop: free.*It is at Mile 1 shop, 12 Ikwerre Road\n- Pickup at Garrison/);
  assert.match(vague[1], /area must be exactly one of: .*Pickup at Mile 1 shop \| Pickup at Garrison/);
  await b.say('Garrison', { reply: 'All set.', order: s.order('pickup at garrison', { address: 'pickup' }), send_payment: true });
  const [o] = await run<{ id: string; number: number; area: string; address: string; delivery: number }>('select * from orders where chat_id = $1', [b.id]);
  assert.deepEqual([o.area, o.address, o.delivery], ['Pickup', 'Garrison, 3 Aba Road', 0]);
  assert.match(b.last().text, /You pick it up at Garrison, 3 Aba Road\./);
  await confirmPayment(o.id);
  await (await sendOn(s.id, o.id, 'packed'))!();
  assert.equal(b.last().text, `Your order ${o.number} is packed and ready to pick up at Garrison, 3 Aba Road.`);
});

test('delivery stays inside the seller’s state, and nothing is paid at the door', async () => {
  const s = await shop();
  const { run } = await load();
  const b = await s.buyer(88035);
  assert.doesNotMatch((await b.say('hi', {}))[0], /We deliver only inside/);
  await run(`update shops set state = 'Lagos' where id = $1`, [s.id]);
  const [p] = await b.say('do you deliver to Kano, pay on delivery', { reply: 'We deliver only inside Lagos.' });
  assert.match(p, /We deliver only inside Lagos State/);
  assert.match(p, /There is no cash and no paying at the door/);
});

test('a place with no price goes to the seller once, and the buyer gets the answer', async () => {
  const s = await shop();
  const { run, alerts } = await load();
  const b = await s.buyer(88006);
  await b.say('deliver to Epe', { reply: 'We are getting the delivery price to Epe for you, and we will message you here.', price_for: 'Epe town' });
  await b.say('Epe town o', { reply: 'We will message you here with it.', price_for: 'Epe town' });
  await alerts(s.owner);
  assert.equal(s.told().filter((t) => /How much does your rider charge to Epe town, and what is the lowest/.test(t)).length, 1);
  const before = b.heard();
  const line = await s.ownerSays('5k to Epe, last 4k', { changes: [{ type: 'area', name: 'Epe town', number: 5000, lowest: 4000 }] });
  assert.equal(line, 'Delivery to Epe town is ₦5,000. With a chance, it is ₦4,000.');
  assert.deepEqual(await run('select charge, lowest from delivery_areas where shop_id = $1 and area = $2', [s.id, 'Epe town']), [{ charge: 5000, lowest: 4000 }]);
  assert.equal((await run('select 1 from lessons where shop_id = $1 and answer is null', [s.id])).length, 0);
  const [event] = await run<{ body: string }>(`select body from messages where chat_id = $1 and who = 'event' order by id desc limit 1`, [b.id]);
  assert.match(event.body, /Delivery to Epe town has a price now.*₦5,000/);
  assert.doesNotMatch(event.body, /4,000/);
  assert.ok(b.heard() >= before);
});

test('the lowest of the rider has to be the owner’s own figure, and never above the charge', async () => {
  const s = await shop();
  const { run } = await load();
  const lekki = (await run<{ id: string }>(`select id from delivery_areas where shop_id = $1 and area = 'Lekki'`, [s.id]))[0].id.slice(0, 8);
  const row = async () => (await run<{ charge: number; lowest: number }>(`select charge, lowest from delivery_areas where shop_id = $1 and area = 'Lekki'`, [s.id]))[0];
  assert.match(await s.ownerSays('Lekki is 3,500 now', { changes: [{ type: 'area', id: lekki, number: 3500, lowest: 2800 }] }), /changed nothing/);
  await s.ownerSays('rider can take 2,500 for Lekki', { changes: [{ type: 'area', id: lekki, lowest: 2500 }] });
  assert.deepEqual(await row(), { charge: 3000, lowest: 2500 });
  await s.ownerSays('Lekki delivery is now 2k', { changes: [{ type: 'area', id: lekki, number: 2000 }] });
  assert.deepEqual(await row(), { charge: 2000, lowest: 2000 }, 'a lower charge takes the lowest down with it');
});

test('before the rider leaves, the buyer says yes, and the seller hears it', async () => {
  const s = await shop();
  const { alerts } = await load();
  const b = await s.buyer(88007);
  const o = await packed(s, b);
  assert.equal(b.last().text, `Your order ${o.number} is packed and the rider can come now. Are you at 5 Admiralty Way to receive it?`);
  await alerts(s.owner);
  assert.ok(!s.told().some((t) => /The rider can go/.test(t)));
  const p = await b.say('yes I dey', { reply: 'Thank you! The rider will come.' });
  assert.match(p[0], /We asked whether order \d+ can be received now/);
  assert.ok((await o.row()).ready_at);
  await alerts(s.owner);
  await alerts(s.owner);
  assert.equal(s.told().filter((t) => t.includes(`Bisi can receive order ${o.number} now. The rider can go.`)).length, 1);
  const { savedOf } = await load();
  assert.equal((await savedOf(s.id)).trips.n, 0);
});

test('"tomorrow" keeps the order, and is never taken for a yes', async () => {
  const s = await shop();
  const { alerts, savedOf, sendOn, followReady } = await load();
  const b = await s.buyer(88008);
  const o = await packed(s, b);
  const p = await b.say('ok tomorrow by 4', { reply: 'Great, the rider is on the way.', receive: { order: o.number, now: true, when: '' } }, { reply: 'No problem, we will keep it for you.', receive: { order: o.number, now: false, when: 'tomorrow by 4' } });
  assert.match(p[1], /did not say that they can receive it now/);
  assert.match(p[1], /the rider has not left yet/);
  const row = await o.row();
  assert.deepEqual([row.ready_at, row.ready_note], [null, 'tomorrow by 4']);
  await alerts(s.owner);
  assert.ok(s.told().some((t) => t.includes('“tomorrow by 4” Keep the rider back')));
  assert.deepEqual((await savedOf(s.id)).trips, { n: 1, money: 3000 });

  await followReady(TEN());
  assert.equal((await o.row()).ready_times, 1, 'not again on the same day');
  await o.later(24);
  const before = b.heard();
  await followReady(NIGHT());
  assert.equal(b.heard(), before, 'never at night');
  await followReady(TEN());
  await followReady(TEN());
  assert.match(b.last().text, /^We still have your order \d+ here\. Are you at 5 Admiralty Way to receive it now\?$/);
  assert.equal(b.heard(), before + 1);
  await b.say('yes', { reply: 'Thank you.' });
  await sendOn(s.id, o.id, 'on_the_way');
  assert.equal((await savedOf(s.id)).trips.n, 1, 'the first trip was still saved');
});

test('a quiet buyer is asked once more, and then the order is on hold; sending it anyway saves nothing', async () => {
  const s = await shop();
  const { alerts, followReady, savedOf, sendOn } = await load();
  const b = await s.buyer(88009);
  const o = await packed(s, b);
  const before = b.heard();
  await followReady(TEN());
  assert.equal(b.heard(), before);
  await o.later(1);
  await followReady(TEN());
  await followReady(TEN());
  assert.equal(b.heard(), before + 1);
  assert.equal((await o.row()).held_at, null);
  await o.later(1);
  await followReady(TEN());
  await alerts(s.owner);
  assert.ok(s.told().some((t) => /has not answered about order \d+, so I have put it on hold/.test(t)));
  assert.equal((await savedOf(s.id)).trips.n, 1);
  assert.ok(await sendOn(s.id, o.id, 'on_the_way'), 'the seller decides');
  assert.equal((await savedOf(s.id)).trips.n, 0);
});

test('a surprise stays one: the buyer is asked, and not about themselves', async () => {
  const s = await shop();
  const b = await s.buyer(88010);
  const o = await packed(s, b, { receiver: 'Ada', gift: true });
  assert.equal(b.last().text, `Your order ${o.number} is packed and the rider can come now. Is someone at 5 Admiralty Way to receive it?`);
});

test('what counts as "send it now"', async () => {
  const { saysReady } = await import('../lib/agent/moments');
  for (const yes of ['yes', 'Yes please', 'ok', 'I dey house', 'send am', 'oya bring am', 'I’m around', 'she is around', 'yeah send the rider', 'we dey', 'I am home now']) assert.equal(saysReady(yes), true, yes);
  for (const no of ['yes but tomorrow', 'ok by 4', 'no', 'not now', 'I’m not around', 'I dey work till evening', 'yes? which order', 'ok wait', 'how much is the black one', 'I am home after 6', 'don’t send am yet']) assert.equal(saysReady(no), false, no);
});

/** A buyer who chose something and then went quiet. */
async function quiet(s: Shop, from: number, hours = 4) {
  const { run } = await load();
  const b = await s.buyer(from);
  await b.say('43 to Lekki', { reply: 'Delivery to Lekki is ₦3,000. What is the address?', order: s.order('Lekki', { address: '' }) });
  await run('update messages set at = at - make_interval(hours => $2) where chat_id = $1', [b.id, hours]);
  return b;
}
test('a buyer who leaves is asked why once, in the day, and never someone who owes us nothing', async () => {
  const s = await shop();
  const { run, askLeavers } = await load();
  const b = await quiet(s, 88011);
  const [fresh, old, waiting] = [await quiet(s, 88012, 1), await quiet(s, 88013, 30), await quiet(s, 88014)];
  await run(`with l as (insert into lessons (shop_id, question) values ($1, 'Real leather?') returning id) insert into lesson_chats select id, $2 from l`, [s.id, waiting.id]);
  const before = [b, fresh, old, waiting].map((x) => x.heard());
  await askLeavers(NIGHT());
  assert.equal(b.heard(), before[0]);
  await Promise.all([askLeavers(TEN()), askLeavers(TEN())]);
  await askLeavers(TEN());
  assert.deepEqual([b, fresh, old, waiting].map((x, i) => x.heard() - before[i]), [1, 0, 0, 0]);
  assert.equal(b.last().text, 'You were about to buy White sneakers. What stopped you: the price, the delivery, or are you not sure about us yet?');
});

test('each reason gets something done about it, and a sale that comes back is counted apart', async () => {
  const s = await shop();
  const { run, askLeavers, confirmPayment, savedOf, stopsOf, savedLines } = await load();
  const reason = async (b: Buyer) => (await run<{ reason: string | null }>('select reason from leavers where chat_id = $1', [b.id]))[0].reason;
  const cost = await quiet(s, 88015);
  const rider = await quiet(s, 88016);
  const trust = await quiet(s, 88017);
  await askLeavers(TEN());

  const p = await cost.say('the price is too much', { reply: 'We can do ₦18,000 for you.', haggling: [{ id: s.code, price: 18000 }] });
  assert.match(p[0], /They went quiet before buying/);
  assert.equal(await reason(cost), 'price');

  const d = await rider.say('na the delivery', { reply: 'With a chance, delivery is ₦2,000. Use one?', why_left: { reason: 'delivery' } });
  assert.match(d[0], /if DELIVERY shows a lower price with a chance, offer to use one/);
  const later = await rider.say('yes. 5 Admiralty Way 08030001111', { reply: 'All set.', order: s.order('Lekki', { use_chance: true }), send_payment: true });
  assert.doesNotMatch(later[0], /They went quiet before buying/);

  const t = await trust.say('I no sure say una legit', { reply: 'You pay into an account made for your order alone.' });
  assert.match(t[0], /Trust: say only what is true here/);
  assert.doesNotMatch(t[0], /Their money is held|Ahia has checked who runs/, 'neither is true for this shop');
  assert.equal(await reason(trust), 'trust');

  const [o] = await run<{ id: string }>(`select id from orders where chat_id = $1 and status = 'waiting'`, [rider.id]);
  await confirmPayment(o.id);
  const saved = await savedOf(s.id);
  assert.deepEqual(saved.back, { n: 1, money: 20000 });
  assert.deepEqual(savedLines(saved), ['₦20,000 in sales came back after I asked why the buyer left.']);
  const stops = await stopsOf(s.id);
  assert.deepEqual([stops.wrote, stops.sent, stops.paid], [3, 1, 1]);
  assert.deepEqual(stops.why.map((w) => w.reason).sort(), ['delivery', 'price', 'trust']);
});

test('goods count as kept only when a buyer said they had paid, and nothing ever came', async () => {
  const s = await shop();
  const { run, savedOf, confirmPayment } = await load();
  const { releaseUnpaid } = await import('../lib/shop-data');
  const over = async (b: Buyer) => { await run(`update orders set hold_until = now() - interval '1 minute' where chat_id = $1 and status = 'waiting'`, [b.id]); await releaseUnpaid(); };
  const buy = async (b: Buyer) => b.say('43 to Yaba', { reply: 'All set.', order: s.order('Yaba'), send_payment: true });
  const [liar, slow, silent] = [await s.buyer(88018), await s.buyer(88019), await s.buyer(88020)];
  for (const b of [liar, slow, silent]) await buy(b);
  await liar.say('I have paid, see the alert', { reply: 'It has not come in yet.' });
  await slow.say('i don pay', { reply: 'E never enter o.' });
  await silent.say('I will pay when I get home', { reply: 'Okay.' });
  assert.equal((await savedOf(s.id)).fakes.n, 0, 'their time is not up');
  for (const b of [liar, slow, silent]) await over(b);
  const [o] = await run<{ id: string }>('select id from orders where chat_id = $1', [slow.id]);
  await confirmPayment(o.id);
  assert.deepEqual((await savedOf(s.id)).fakes, { n: 1, money: 20000 });

  // The first transfer never arrived, and they bought it again and paid.
  await buy(liar);
  const [again] = await run<{ id: string }>(`select id from orders where chat_id = $1 and status = 'waiting'`, [liar.id]);
  await confirmPayment(again.id);
  assert.equal((await savedOf(s.id)).fakes.n, 0, 'someone who paid in the end was honest');
});

test('the evening report says what was saved, and says nothing when nothing was', async () => {
  const s = await shop();
  const { report, lookAtShops, run } = await load();
  const today = async () => report((await lookAtShops(s.owner)).shops, 'today');
  assert.doesNotMatch(await today(), /not wasted|stayed with you|came back/);
  const b = await s.buyer(88021);
  const o = await packed(s, b);
  await b.say('not now, maybe friday', { reply: 'No problem.', receive: { order: o.number, now: false, when: 'maybe friday' } });
  assert.match(await today(), /₦3,000 in rider trips not wasted: 1 order stayed with you while the buyer was not ready\./);
  await run(`update orders set held_at = held_at - interval '2 days' where id = $1`, [o.id]);
  assert.doesNotMatch(await today(), /not wasted/);
  assert.match(await report((await lookAtShops(s.owner)).shops, 'week'), /not wasted/);
});

/** What the rules see, without a database. */
const view = (more: Partial<View>, ...lines: [who: string, body: string][]) => ({
  shop: { pickup: true, place: 'Ikeja', ask_new_areas: true }, items: [], lessons: [], asked: [], orders: [], waits: [], haggle: {}, draft: null,
  areas: [{ id: '', area: 'Lekki', courier: '', charge: 3000, lowest: 2000, takes: '' }], talk: lines.map(([who, body]) => ({ who, body, shown: [] })), ...more,
} as unknown as View);
test('a place that is not known is never priced, and is asked about only once', async () => {
  const { check, tidy } = await import('../lib/agent/rules');
  const v = view({}, ['buyer', 'deliver to Epe']);
  assert.match(check(v, tidy(v, { reply: 'Okay, Epe.', price_for: 'Epe' }))[0], /say that you will message them here/);
  assert.deepEqual(check(v, tidy(v, { reply: 'We will message you here with the price to Epe.', price_for: 'Epe' })), []);
  v.asked = ['How much does your rider charge to Epe, and what is the lowest they would take?'];
  assert.equal(tidy(v, { reply: 'x', price_for: 'Epe' }).price_for, null);
  assert.equal(tidy(v, { reply: 'x', price_for: 'lekki' }).price_for, null);
  v.asked = [];
  v.shop.ask_new_areas = false;
  assert.equal(tidy(v, { reply: 'x', price_for: 'Epe' }).price_for, null);
});
test('the words about a new price are short, and in Pidgin only for those who write it', async () => {
  const { sayMoments } = await import('../lib/agent/moments');
  const chances = { used: 3, month: 3, extra: 0, plan: 'can' as const };
  const draft = { area: 'Lekki' };
  const say = (v: View) => sayMoments(v, { reply: 'x', more_chances: 'ask' }).reply;
  assert.match(say(view({ chances, draft }, ['buyer', 'abeg reduce am, una delivery too cost'], ['buyer', 'wetin una fit do'])), /^You don use your 3 delivery chances.*You want am\?$/);
  assert.match(say(view({ chances, draft }, ['buyer', 'please reduce the delivery'])), /^You have used your 3 delivery chances.*Do you want that\?$/);
});
