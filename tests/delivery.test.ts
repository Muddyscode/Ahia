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
  ...(await import('../lib/saved')), ...(await import('../lib/order-moves')), ...(await import('../lib/payments')), ...(await import('../lib/chances')), ...(await import('../lib/owner/news')), ...(await import('../lib/owner/chat')),
});
/** 10 in the morning in Lagos, today, so the tests give the same answer at any hour. */
const TEN = () => { const d = new Date(); d.setUTCHours(9, 0, 0, 0); return d; };
const NIGHT = () => { const d = new Date(); d.setUTCHours(1, 0, 0, 0); return d; };

let n = 0;
let update = 0;
/** A shop whose rider asks ₦3,000 to Lekki and takes ₦2,000, and a buyer on Telegram. */
async function shop() {
  const { run, receive, answer, newLink } = await load();
  const at = 7000 + 10 * ++n;
  const [o] = await run<{ id: string }>('insert into owners (phone) values ($1) returning id', [`d${n}`]);
  const [s] = await run<{ id: string }>(`insert into shops (owner_id, slug, name, sells, place, opened_at) values ($1, $2, 'Ziva', '{Shoes}', 'Yaba', now()) returning id`, [o.id, `del-${n}`]);
  const [i] = await run<{ id: string }>(`insert into items (shop_id, name, price, lowest) values ($1, 'White sneakers', 20000, 15000) returning id`, [s.id]);
  await run(`insert into stock values ($1, '43', 0, 9)`, [i.id]);
  await run(`insert into delivery_areas (shop_id, area, courier, charge, lowest) values ($1, 'Lekki', 'Kunle', 3000, 2000), ($1, 'Ajah', 'Kunle', 4000, 3000), ($1, 'Yaba', 'Kunle', 1500, null)`, [s.id]);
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
    id: s.id, owner: o.id, code: i.id.slice(0, 8), buyer, told: () => sent.filter((m) => m.chat_id === String(at)).map((m) => m.text),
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
  await b.say('43, deliver to Lekki', { reply: 'All set.', order: s.order('Lekki', more), send_payment: true });
  const [o] = await run<{ id: string; number: number }>(`select id, number from orders where chat_id = $1 and status = 'waiting'`, [b.id]);
  await confirmPayment(o.id);
  await b.say('ok', { reply: 'We have your payment, thank you.' });
  const tell = await sendOn(s.id, o.id, 'packed');
  await tell!();
  const row = async () => (await run<{ status: string; ready_at: Date | null; ready_note: string; held_at: Date | null; ready_times: number }>('select * from orders where id = $1', [o.id]))[0];
  return { ...o, row, later: (hours: number) => run(`update orders set ready_asked_at = ready_asked_at - make_interval(hours => $2), ready_again_at = ready_again_at - make_interval(hours => $2) where id = $1`, [o.id, hours]) };
}

test('the delivery price comes down in three steps, and only the third reaches the least the rider takes', async () => {
  const { areaFor, deliveryLow, planHelps } = await import('../lib/delivery');
  const a = { id: '', area: 'Lekki', courier: '', charge: 3000, lowest: 2000, takes: '' };
  const low = (used: number, won?: number, extra = 0) => deliveryLow(areaFor(a, won), { used, extra, plan: null });
  assert.deepEqual([low(0), low(1), low(2)], [2600, 2250, 2000]);
  assert.equal(low(1, 2200), 2000, 'a chance always brings the price down, or there is none to use');
  assert.equal(low(3, undefined, 5), 2000, 'a paid chance goes straight to the lowest');
  assert.equal(deliveryLow(areaFor({ ...a, charge: 500, lowest: 450 }), { used: 0, extra: 0, plan: null }), 450);
  assert.equal(areaFor({ ...a, lowest: 2400 }, 2100).charge, 2400, 'the rider takes more now');
  assert.equal(areaFor({ ...a, charge: 1900, lowest: 1500 }, 2100).charge, 1900, 'nobody pays more than everybody else');
  assert.equal(areaFor({ ...a, lowest: null }).charge, 3000);
  const spent = { used: 3, extra: 0, plan: 'can' as const };
  assert.deepEqual([planHelps(areaFor(a), spent), planHelps(areaFor(a, 2000), spent), planHelps(areaFor({ ...a, lowest: null }), spent)], [true, false, false], 'nobody pays for chances that cannot lower the price');
});

test('a buyer bargains over delivery three times a month, keeps what they won, and the secret lowest is never told', async () => {
  const s = await shop();
  const b = await s.buyer(1);
  const first = await b.say('the sneakers in 43, deliver to Lekki', { reply: 'Delivery to Lekki is ₦3,000.', order: s.order('Lekki', { address: '' }) });
  assert.match(first[0], /- Lekki: delivery ₦3,000\. If they ask for less delivery money .* down to ₦2,600 and no lower.*one of the 3 chances/);
  assert.doesNotMatch(/^DELIVERY\n[^]*?\n\n/m.exec(first[0])![0], /2,000|2000/);
  assert.match(first[0], /- Yaba: delivery ₦1,500, fixed, no discount/);

  const greedy = await b.say('delivery too much, do 2k', { reply: '2k is fine for delivery', delivery_price: 2000 }, { reply: 'We can do ₦2,600 for delivery.', delivery_price: 2600 });
  assert.match(greedy[1], /delivery to Lekki cannot go below ₦2,600/);
  const next = await b.say('ok 2,300 for delivery', { reply: 'Delivery ₦2,300 then.', delivery_price: 2300 });
  assert.match(next[0], /- Lekki: delivery ₦2,600 \(they bargained for this/);
  assert.match(next[0], /₦2,300 is good, so say yes to it/);
  await b.say('hmm rider money still high', { reply: 'Last for delivery is ₦2,000.', delivery_price: 2000 });
  const { run } = await load();
  await b.say('ok 5 Admiralty Way 08030001111', { reply: 'All set.', order: s.order(), send_payment: true });
  const [o] = await run<{ delivery: number; goods_total: number }>('select * from orders where chat_id = $1', [b.id]);
  assert.deepEqual([o.goods_total, o.delivery], [20000, 2000]);
  assert.match(b.last().text, /Goods ₦20,000\nDelivery ₦2,000/);

  // A new month.
  await run(`update delivery_offers set at = at - interval '32 days' where chat_id = $1`, [b.id]);
  assert.match((await b.say('hi again', {}))[0], /- Lekki: delivery ₦3,000\..*one of the 3 chances/);
});

test('a price agreed in the same message as the payment is the price they pay', async () => {
  const s = await shop();
  const { run } = await load();
  const b = await s.buyer(2);
  await b.say('43 to Lekki', { reply: 'Delivery is ₦3,000.', order: s.order('Lekki', { address: '' }) });
  await b.say('do 2,700 for delivery and I pay now. 5 Admiralty Way 08030001111', { reply: 'Okay, ₦2,700 for delivery.', delivery_price: 2700, order: s.order(), send_payment: true });
  assert.deepEqual((await run<{ delivery: number }>('select delivery from orders where chat_id = $1', [b.id])).map((o) => o.delivery), [2700]);
  assert.equal((await run<{ draft: { delivery?: number } }>('select draft from chats where id = $1', [b.id]))[0].draft.delivery, undefined, 'an old agreement must not come back later');
});

test('bargaining over the goods never uses up a delivery chance, and nobody is undercut', async () => {
  const s = await shop();
  const { run } = await load();
  const b = await s.buyer(3);
  await b.say('43 to Lekki', { reply: 'The sneakers are ₦20,000.', order: s.order() });
  const wrong = await b.say('last price for the sneakers?', { reply: '₦18,000, and delivery ₦2,600.', delivery_price: 2600 }, { reply: '₦18,000 for you.', haggling: [{ id: s.code, price: 18000 }] });
  assert.match(wrong[1], /have not asked for a lower delivery price/);
  const words = await b.say('ok', { reply: 'Delivery is ₦2,500 then.' }, { reply: 'Okay.' });
  assert.match(words[1], /delivery to Lekki is ₦3,000, not ₦2,500/);
  const taken = await b.say('delivery 2,800', { reply: 'Delivery ₦2,600.', delivery_price: 2600 }, { reply: 'Delivery ₦2,800 works.', delivery_price: 2800 });
  assert.match(taken[1], /offered ₦2,800 for delivery themselves/);
  assert.equal((await run('select 1 from delivery_offers where chat_id = $1', [b.id])).length, 1);
});

/** Uses up the three chances on Lekki. */
async function spend(s: Shop, b: Buyer) {
  await b.say('43 to Lekki', { reply: 'Delivery to Lekki is ₦3,000.', order: s.order() });
  for (const price of [2600, 2250, 2000]) await b.say('reduce the delivery', { reply: `Delivery ₦${price.toLocaleString('en-NG')}.`, delivery_price: price });
}
test('after three chances the price stands, and more are offered only where they can help', async () => {
  const s = await shop();
  const { run } = await load();
  const b = await s.buyer(4);
  await spend(s, b);
  await b.say('reduce the delivery again', { reply: 'Delivery to Lekki stays at ₦2,000.' });
  assert.equal((await run('select 1 from chance_plans where app_user = $1', ['4'])).length, 0, 'the price is at its lowest, so there is nothing to sell them');

  await b.say('what of Ajah', { reply: 'Delivery to Ajah is ₦4,000.', order: s.order('Ajah') });
  const p = await b.say('ah, reduce the delivery', { reply: 'Delivery can be ₦3,200.', delivery_price: 3200 });
  assert.match(p[0], /used their 3 chances to bargain over delivery this month/);
  assert.equal(b.last().text, 'You have used your 3 delivery chances for this month, so delivery stays at ₦4,000. ₦500 gives you 10 more for 30 days, in any shop on Ahia. Do you want that?');

  await b.say('no thanks', { reply: 'No problem.' });
  await b.say('but reduce the delivery na', { reply: 'Delivery stays at ₦4,000.' });
  assert.equal(b.last().text, 'Delivery stays at ₦4,000.', 'it is offered once');
});

test('more chances are paid for once, work in every shop, and run out', async () => {
  const s = await shop();
  const { run, settlePlan, planCounts } = await load();
  const b = await s.buyer(5);
  await spend(s, b);
  await b.say('deliver to Ajah instead', { reply: 'Delivery to Ajah is ₦4,000.', order: s.order('Ajah') });
  await b.say('reduce the delivery', { reply: 'Hmm.' });
  await b.say('ok', { reply: 'Okay.' });
  const button = b.last().reply_markup!.inline_keyboard[0][0];
  assert.equal(button.text, 'Pay ₦500');
  await (await s.tap(999, button.callback_data!))!();
  assert.doesNotMatch(b.last().text, /payment is in/, 'only the buyer can pay');
  await (await s.tap(5, button.callback_data!))!();
  assert.match(b.last().text, /^Your payment is in, thank you\. You have 10 more delivery chances until \d+ \w+\./);
  assert.equal(await settlePlan(button.callback_data!.slice(5)), false, 'the same payment twice counts once');

  const now = await b.say('do 3k for the delivery', { reply: 'Delivery ₦3,000 it is.', delivery_price: 3000 });
  assert.match(now[0], /- Ajah: delivery ₦4,000\. .*₦3,000 and no lower.*one of the 10 chances/);
  const other = await shop();
  const same = await other.buyer(5);
  await spend(other, same);
  assert.match((await same.say('Ajah', { order: other.order('Ajah') }))[0], /- Ajah: delivery ₦4,000\. .*one of the 9 chances/, 'their own three in the new shop come first');
  await run(`update chance_plans set ends_at = now() - interval '1 minute' where app_user = '5'`);
  assert.match((await same.say('hello', {}))[0], /- Ajah: delivery ₦4,000\. They have used their 3 chances/);
  const counts = await planCounts();
  assert.ok(counts.offered >= 1 && counts.paid >= 1 && counts.yes >= counts.paid, JSON.stringify(counts));
});

test('a place with no price goes to the seller once, and the buyer gets the answer', async () => {
  const s = await shop();
  const { run, alerts } = await load();
  const b = await s.buyer(6);
  await b.say('deliver to Epe', { reply: 'We are getting the delivery price to Epe for you, and we will message you here.', price_for: 'Epe town' });
  await b.say('Epe town o', { reply: 'We will message you here with it.', price_for: 'Epe town' });
  await alerts(s.owner);
  assert.equal(s.told().filter((t) => /How much does your rider charge to Epe town, and what is the lowest/.test(t)).length, 1);
  const before = b.heard();
  const line = await s.ownerSays('5k to Epe, last 4k', { changes: [{ type: 'area', name: 'Epe town', number: 5000, lowest: 4000 }] });
  assert.equal(line, 'Delivery to Epe town is ₦5,000. If they bargain, I will not go below ₦4,000.');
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
  const b = await s.buyer(7);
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
  const b = await s.buyer(8);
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
  const b = await s.buyer(9);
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
  const b = await s.buyer(10);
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
  const b = await quiet(s, 11);
  const [fresh, old, waiting] = [await quiet(s, 12, 1), await quiet(s, 13, 30), await quiet(s, 14)];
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
  const cost = await quiet(s, 15);
  const rider = await quiet(s, 16);
  const trust = await quiet(s, 17);
  await askLeavers(TEN());

  const p = await cost.say('the price is too much', { reply: 'We can do ₦18,000 for you.', haggling: [{ id: s.code, price: 18000 }] });
  assert.match(p[0], /They went quiet before buying/);
  assert.equal(await reason(cost), 'price');

  await rider.say('na the delivery', { reply: 'We can bring delivery down to ₦2,600.', delivery_price: 2600, why_left: { reason: 'delivery' } });
  assert.deepEqual(await run('select price, free from delivery_offers where chat_id = $1', [rider.id]), [{ price: 2600, free: true }]);
  const later = await rider.say('ok 5 Admiralty Way 08030001111', { reply: 'All set.', order: s.order(), send_payment: true });
  assert.match(later[0], /one of the 3 chances/, 'it used up none of theirs');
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
  const buy = async (b: Buyer) => b.say('43 to Lekki', { reply: 'All set.', order: s.order(), send_payment: true });
  const [liar, slow, silent] = [await s.buyer(18), await s.buyer(19), await s.buyer(20)];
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
  const b = await s.buyer(21);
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
  areas: [{ id: '', area: 'Lekki', courier: '', charge: 3000, full: 3000, lowest: 2000, takes: '' }], talk: lines.map(([who, body]) => ({ who, body, shown: [] })), ...more,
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
  const chances = { used: 3, extra: 0, plan: 'can' as const };
  const draft = { area: 'Lekki' };
  const say = (v: View) => sayMoments(v, { reply: 'x', more_chances: 'ask' }).reply;
  assert.match(say(view({ chances, draft }, ['buyer', 'abeg reduce am, una delivery too cost'], ['buyer', 'wetin una fit do'])), /^You don use your 3 delivery chances.*You want am\?$/);
  assert.match(say(view({ chances, draft }, ['buyer', 'please reduce the delivery'])), /^You have used your 3 delivery chances.*Do you want that\?$/);
});
