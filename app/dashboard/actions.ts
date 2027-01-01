'use server';
import { randomInt } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import type { Answer } from '@/components/ui/form';
import { answer, passOn, tellNewArea, tellWaiting } from '@/lib/agent/answer';
import { AGENT_ON } from '@/lib/agent/gemini';
import { signOut } from '@/lib/auth';
import { bachsTakes } from '@/lib/bachs';
import { all, run } from '@/lib/db';
import { TEST_MODE } from '@/lib/env';
import { readItem, saveItem } from '@/lib/items';
import { NOT_YET, STATES } from '@/lib/delivery';
import { naira, readMoney } from '@/lib/money';
import { myShop, SHOP_COOKIE, shopsOf } from '@/lib/my-shop';
import { keepOrder, refundOrder, sendOn, refuseOrder } from '@/lib/order-moves';
import { answerOwner, newLink, openChat } from '@/lib/owner/chat';
import { REPORT_HOURS } from '@/lib/owner/rules';
import { confirmPayment } from '@/lib/payments';
import { readPhone } from '@/lib/phone';
import { askReady } from '@/lib/ready';
import { CAN_SEND, deliver } from '@/lib/send';
import { areasOf, itemsOf, messagesOf, moveOrder, recordPaidSale, releaseUnpaid } from '@/lib/shop-data';
import { COLOURS } from '@/lib/shops';
import { riderLink } from '@/lib/riders';
import { botName } from '@/lib/telegram-api';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const text = (d: FormData, k: string, most = 80) => String(d.get(k) ?? '').trim().slice(0, most);
const id = (d: FormData, k = 'id') => (UUID.test(text(d, k)) ? text(d, k) : '00000000-0000-0000-0000-000000000000');
const fresh = () => revalidatePath('/dashboard', 'layout');

/* ---------- orders ---------- */
export async function advance(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const to = (['packed', 'on_the_way', 'delivered'] as const).find((s) => s === text(d, 'to'));
  const tell = to && (await sendOn(shop.id, id(d), to));
  if (tell) after(tell);
  fresh();
  if (!tell) return { error: 'This order has already moved on. Here is where it is now.' };
}
/** The seller wants to know now, for instance in the evening of a day the buyer named. */
export async function askAgain(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const [mine] = await run<{ id: string }>('select id from orders where id = $1 and shop_id = $2', [id(d), shop.id]);
  const ask = mine ? await askReady(mine.id) : null;
  if (ask) after(ask);
  fresh();
  return ask ? { done: 'Asked. We will tell you what they say.' } : { error: 'This order is not waiting for the buyer any more.' };
}
export async function askRefund(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const moved = await moveOrder(shop.id, id(d), 'refund_asked', text(d, 'reason', 300));
  fresh();
  return moved ? { done: 'It is on your refunds page. Nothing has been sent back yet.' } : { error: 'This order cannot be refunded.' };
}
export async function decideRefund(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const refund = text(d, 'decision') === 'refund';
  if (refund) {
    // Sending real money back goes through Bachs, which is not connected yet.
    const [order] = await run<{ test: boolean }>('select test from orders where id = $1 and shop_id = $2', [id(d), shop.id]);
    if (!order?.test) return { error: 'Refunds are not switched on yet.' };
  }
  const tell = refund ? await refundOrder(shop.id, id(d)) : await keepOrder(shop.id, id(d));
  if (tell) after(tell);
  fresh();
  if (!tell) return { error: 'This one has already been settled.' };
}

/* ---------- stock ---------- */
export async function changeCount(d: FormData) {
  const shop = await myShop();
  const by = text(d, 'by') === '1' ? 1 : -1;
  await run(
    `update stock s set left_count = greatest(0, left_count + $4) from items i
     where i.id = s.item_id and i.shop_id = $1 and s.item_id = $2 and s.size = $3`, [shop.id, id(d), text(d, 'size', 20), by]);
  if (by > 0) after(() => tellWaiting(shop.id));
  fresh();
}
export async function saveStockItem(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const item = readItem(d);
  if ('error' in item) return item;
  const old = text(d, 'id') ? id(d) : undefined;
  const saved = await saveItem(shop.id, item, old);
  if (!saved) return { error: 'This item is no longer in your shop.' };
  after(() => tellWaiting(shop.id));
  fresh();
  if (!old) redirect('/dashboard/stock');
  return { done: 'Saved. Your shop page shows it now.' };
}
export async function removeItem(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  await run('update items set removed_at = now() where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
  redirect('/dashboard/stock');
}

/* ---------- delivery ---------- */
export async function addArea(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const area = text(d, 'area', 60);
  const charge = readMoney(text(d, 'charge') || '0');
  if (!area) return { error: 'Which area?' };
  if (charge === null) return { error: 'Write the charge in naira, such as 2,500.' };
  const low = text(d, 'lowest') ? readMoney(text(d, 'lowest')) : undefined;
  if (low === null) return { error: 'Write the lowest the rider takes in naira, such as 2,000.' };
  if (low !== undefined && low > charge) return { error: 'The lowest cannot be more than the charge.' };
  const [made] = await run<{ id: string }>('insert into delivery_areas (shop_id, area, rider_id, charge, lowest, takes) values ($1, $2, (select id from riders where id = $3 and shop_id = $1), $4, $5, $6) returning id', [shop.id, area, text(d, 'rider') ? id(d, 'rider') : null, charge, low ?? null, text(d, 'takes', 80)]);
  after(() => tellNewArea(shop.id, made.id));
  fresh();
  return { done: `${area} added.` };
}
/** The ready zones that the seller put a price on. The ones left empty are not theirs. */
export async function addReady(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const made: string[] = [];
  const todo: [string, number, number | null][] = [];
  for (let n = 0; d.has(`area${n}`) && n < 40; n++) {
    const area = text(d, `area${n}`, 120);
    if (!area || !text(d, `charge${n}`)) continue;
    const charge = readMoney(text(d, `charge${n}`));
    const low = text(d, `lowest${n}`) ? readMoney(text(d, `lowest${n}`)) : undefined;
    if (charge === null || low === null) return { error: `Write the prices for ${area} in naira, such as 2,500.` };
    if (low !== undefined && low > charge) return { error: `The lowest for ${area} cannot be more than the price.` };
    todo.push([area, charge, low ?? null]);
  }
  if (!todo.length) return { error: 'Put your rider’s price on the zones you deliver to.' };
  await all(async (q) => {
    for (const [area, charge, low] of todo)
      made.push((await q<{ id: string }>('insert into delivery_areas (shop_id, area, rider_id, charge, lowest) values ($1, $2, (select id from riders where id = $3 and shop_id = $1), $4, $5) returning id', [shop.id, area, text(d, 'rider') ? id(d, 'rider') : null, charge, low]))[0].id);
  });
  after(async () => { for (const a of made) await tellNewArea(shop.id, a); });
  fresh();
  return { done: todo.length === 1 ? 'One zone added.' : `${todo.length} zones added.` };
}
/** Another name, price, rider or time for a zone. Orders that are paid keep what they had. */
export async function changeArea(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const area = text(d, 'area', 120);
  const charge = readMoney(text(d, 'charge'));
  const low = text(d, 'lowest') ? readMoney(text(d, 'lowest')) : undefined;
  if (!area) return { error: 'Which places are in this zone?' };
  if (charge === null || low === null) return { error: 'Write the prices in naira, such as 2,500.' };
  if (low !== undefined && low > charge) return { error: 'The lowest cannot be more than the price.' };
  await run('update delivery_areas set area = $3, charge = $4, lowest = $5, takes = $6, rider_id = (select id from riders where id = $7 and shop_id = $1) where id = $2 and shop_id = $1',
    [shop.id, id(d), area, charge, low ?? null, text(d, 'takes', 80), text(d, 'rider') ? id(d, 'rider') : null]);
  fresh();
  return { done: 'Saved.' };
}
export async function removeArea(d: FormData) {
  const shop = await myShop();
  await run('delete from delivery_areas where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
}
export async function saveElsewhere(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  await run('update shops set elsewhere = $2 where id = $1', [shop.id, text(d, 'elsewhere', 300) || NOT_YET]);
  fresh();
  return { done: 'Saved.' };
}

export async function addRider(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const name = text(d, 'name', 60);
  if (!name) return { error: 'What is the rider called?' };
  await run('insert into riders (shop_id, name, phone) values ($1, $2, $3)', [shop.id, name, text(d, 'phone', 20)]);
  fresh();
  return { done: `${name} is your rider now. Send them their link, so Ahia can write to them.` };
}
export async function removeRider(d: FormData) {
  const shop = await myShop();
  await run('delete from riders where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
}
export async function linkRider(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const bot = await botName();
  if (!bot) return { error: 'Telegram is not switched on yet.' };
  const link = await riderLink(shop.id, id(d));
  return link ? { done: `Send them this. It works once, for a day: https://t.me/${bot}?start=${link}` } : { error: 'That rider is gone.' };
}
export async function addPickup(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const name = text(d, 'name', 60);
  if (!name) return { error: 'What do people call the place?' };
  await run('insert into pickup_places (shop_id, name, address) values ($1, $2, $3)', [shop.id, name, text(d, 'address', 200)]);
  fresh();
  return { done: `Buyers can pick up at ${name} now.` };
}
export async function removePickup(d: FormData) {
  const shop = await myShop();
  await run('delete from pickup_places where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
}
export async function saveState(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const state = text(d, 'state');
  if (state && !STATES.includes(state)) return { error: 'Pick one of the states.' };
  await run('update shops set state = $2 where id = $1', [shop.id, state]);
  fresh();
  return { done: 'Saved.' };
}

/* ---------- switches ---------- */
export async function flip(d: FormData) {
  const shop = await myShop();
  const which = text(d, 'which');
  if (which === 'hold') await run('update shops set hold_money = not hold_money where id = $1', [shop.id]);
  if (which === 'courier') await run('update shops set ahia_pays_courier = not ahia_pays_courier where id = $1', [shop.id]);
  if (which === 'pickup') await run('update shops set pickup = not pickup where id = $1', [shop.id]);
  if (which === 'areas') await run('update shops set ask_new_areas = not ask_new_areas where id = $1', [shop.id]);
  if (which === 'pause') await run('update shops set paused_at = case when paused_at is null then now() end where id = $1', [shop.id]);
  fresh();
}

/* ---------- teaching ---------- */
export async function refused(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const whose = text(d, 'whose');
  if (whose !== 'buyer' && whose !== 'shop') return { error: 'Why did it come back?' };
  if (!(await refuseOrder(shop.id, id(d), whose, d.has('back')))) return { error: 'This order is not on its way.' };
  fresh();
  return { done: 'Saved. Decide the refund under Refunds.' };
}
export async function teach(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const reply = text(d, 'answer', 600);
  if (!reply) return { error: 'Write the answer you would give.' };
  const [asked] = text(d, 'id') ? await run<{ place: string | null }>('select place from lessons where id = $2 and shop_id = $1 and answer is null', [shop.id, id(d)]) : [];
  // "3k, last 2,500" is what the rider charges, so it becomes a delivery area.
  const said = asked?.place ? (reply.match(/[\d.,]+\s*k?\b/gi) ?? []).map(readMoney).filter((n) => n !== null) : [];
  if (asked?.place && said.length && said.length <= 2) {
    const [made] = await run<{ id: string }>('insert into delivery_areas (shop_id, area, charge, lowest) values ($1, $2, $3, $4) returning id', [shop.id, asked.place, Math.max(...said), said.length > 1 ? Math.min(...said) : null]);
    after(() => tellNewArea(shop.id, made.id));
    fresh();
    return { done: `Saved. Delivery to ${asked.place} is ${naira(Math.max(...said))} now.` };
  }
  if (text(d, 'id')) {
    await run('update lessons set answer = $3 where id = $2 and shop_id = $1', [shop.id, id(d), reply]);
    after(() => passOn(shop.id, id(d)));
  }
  else {
    const question = text(d, 'question', 200);
    if (!question) return { error: 'What would a buyer ask?' };
    await run('insert into lessons (shop_id, question, answer) values ($1, $2, $3)', [shop.id, question, reply]);
  }
  fresh();
  return { done: 'Saved for good.' };
}
export async function forget(d: FormData) {
  const shop = await myShop();
  await run('delete from lessons where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
}

/* ---------- shop page and settings ---------- */
export async function saveLook(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const colour = text(d, 'colour');
  const name = text(d, 'name', 40);
  if (!Object.hasOwn(COLOURS, colour)) return { error: 'Pick one of the six colours.' };
  if (!name) return { error: 'Your shop needs a name.' };
  await run('update shops set colour = $2, name = $3, line = $4 where id = $1', [shop.id, colour, name, text(d, 'line', 120)]);
  fresh();
  return { done: 'Saved. Your page wears it now.' };
}
export async function saveSettings(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const app = (['wa', 'tg', 'ig'] as const).find((a) => a === text(d, 'app'));
  const raw = text(d, 'handle');
  const handle = app === 'wa' ? readPhone(raw) : /^@?[A-Za-z0-9._]{3,32}$/.test(raw) ? raw.replace('@', '') : null;
  if (!app || !handle) return { error: app === 'wa' ? 'Write the WhatsApp number, like 0803 555 0142.' : 'Write your username, like @zivawears.' };
  const voice = (['friendly', 'direct', 'polished'] as const).find((v) => v === text(d, 'voice')) ?? shop.voice;
  await run('update shops set chat_app = $2, chat_handle = $3, voice = $4 where id = $1', [shop.id, app, handle, voice]);
  fresh();
  return { done: 'Saved.' };
}
export async function switchShop(d: FormData) {
  const shop = await myShop();
  const other = (await shopsOf(shop.owner_id)).find((s) => s.id === id(d) && s.opened_at);
  if (other) (await cookies()).set(SHOP_COOKIE, other.id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 31536000 });
  fresh();
  redirect('/dashboard');
}
export async function leave() {
  await signOut();
  redirect('/');
}

/* ---------- chats ---------- */
/** The owner takes a chat from Ahia, or gives it back. */
export async function takeOver(d: FormData) {
  const shop = await myShop();
  const [chat] = await run<{ id: string; taken_over: boolean }>('update chats set taken_over = not taken_over, stuck = false, tries = 0 where id = $1 and shop_id = $2 returning id, taken_over', [id(d), shop.id]);
  if (chat && !chat.taken_over) after(() => answer(chat.id));
  fresh();
}
export async function writeToBuyer(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const body = text(d, 'body', 1500);
  if (!body) return { error: 'Write something first.' };
  const [chat] = await run<{ id: string; app: string }>('select id, app from chats where id = $1 and shop_id = $2', [id(d), shop.id]);
  if (!chat || !CAN_SEND(chat.app)) return { error: 'We cannot write to this app yet.' };
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body) values ($1, 'owner', $2) returning id::text`, [chat.id, body]);
  // Your own words answer everything that came before them.
  await run('update chats set answered_id = $2, stuck = false, tries = 0, changed_at = now() where id = $1', [chat.id, m.id]);
  const sent = await deliver(m.id);
  fresh();
  if (!sent) return { error: 'It did not go through. It is saved below, so you can send it again.' };
}
export async function sendAgain(d: FormData) {
  const shop = await myShop();
  const [m] = await run<{ id: string }>('select m.id::text from messages m join chats c on c.id = m.chat_id where m.id = $1 and c.shop_id = $2 and m.failed', [Number(text(d, 'message')) || 0, shop.id]);
  if (m) await deliver(m.id);
  fresh();
}
export async function tryAnswering(d: FormData) {
  const shop = await myShop();
  const [chat] = await run<{ id: string }>('select id from chats where id = $1 and shop_id = $2', [id(d), shop.id]);
  if (chat) await answer(chat.id, { pause: 0 });
  fresh();
}

/* ---------- trying your own agent ---------- */
/** The owner plays the buyer. This chat never reaches a real buyer. */
export async function practise(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  if (!AGENT_ON) return { error: 'Ahia needs its Google key before it can answer.' };
  const body = text(d, 'body', 1500);
  if (!body) return { error: 'Write what a buyer would write.' };
  const [chat] = await run<{ id: string }>(
    `insert into chats (shop_id, app, app_user) values ($1, 'try', 'owner') on conflict (shop_id, app, app_user) do update set changed_at = now() returning id`, [shop.id]);
  await run(`insert into messages (chat_id, who, body) values ($1, 'buyer', $2)`, [chat.id, body]);
  await answer(chat.id, { pause: 0 });
  const last = (await messagesOf(shop.id, chat.id)).at(-1);
  fresh();
  if (last?.who === 'buyer') return { error: 'It could not answer just now. Your message is saved, so send another to try again.' };
}
export async function practiseAgain() {
  const shop = await myShop();
  const [chat] = await run<{ id: string }>(`select id from chats where shop_id = $1 and app = 'try'`, [shop.id]);
  if (chat) {
    await releaseUnpaid(run, chat.id);
    await run('delete from chats where id = $1', [chat.id]);
  }
  fresh();
}

/** Stands in for Bachs in the practice chat when Bachs does not take the payment: with no key, or on a live site, where practice must cost nothing. */
export async function payPractice(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const [order] = await run<{ id: string; test: boolean }>(
    `select o.id, o.test from orders o join chats c on c.id = o.chat_id where o.id = $1 and o.shop_id = $2 and o.test and o.checkout_key is null and c.app = 'try' and o.status = 'waiting' and o.hold_until > now()`, [id(d), shop.id]);
  if (!order || bachsTakes(order)) return { error: 'This payment has closed. Ask for a new one in the chat.' };
  const chat = await confirmPayment(order.id);
  if (chat) await answer(chat, { pause: 0 });
  fresh();
}

/* ---------- running the shop by message ---------- */
export async function textAhia(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  if (!AGENT_ON) return { error: 'Ahia needs its Google key before it can answer.' };
  const body = text(d, 'body', 1500);
  if (!body) return { error: 'Write what you want done.' };
  await openChat(shop.owner_id);
  await run(`insert into owner_messages (owner_id, who, body, web) values ($1, 'owner', $2, true)`, [shop.owner_id, body]);
  await answerOwner(shop.owner_id, { pause: 0 });
  fresh();
}
export async function connectOwner(_: Answer): Promise<Answer> {
  const shop = await myShop();
  const bot = await botName();
  if (!bot) return { error: 'Telegram is not switched on yet.' };
  redirect(`https://t.me/${bot}?start=${await newLink(shop.owner_id)}`);
}
export async function disconnectOwner() {
  const shop = await myShop();
  await run('update owner_chats set telegram = null where owner_id = $1', [shop.owner_id]);
  fresh();
}
export async function saveReportHour(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const hour = Number(text(d, 'hour'));
  if (!REPORT_HOURS.includes(hour)) return { error: 'Pick one of the hours.' };
  await openChat(shop.owner_id);
  await run('update owner_chats set report_hour = $2 where owner_id = $1', [shop.owner_id, hour]);
  fresh();
  return { done: 'Saved.' };
}

/* ---------- pretend sales, in test mode only ---------- */
const BUYERS = ['Bisi Adeyemi', 'Chidi Okafor', 'Halima Bello', 'Femi Ojo', 'Ngozi Eze', 'Tunde Alabi', 'Amaka Obi'];
export async function pretendSale(_: Answer): Promise<Answer> {
  if (!TEST_MODE) return { error: 'This is not switched on for your shop.' };
  const shop = await myShop();
  if (shop.stopped_at) return { error: 'Ahia has stopped sales in this shop.' };
  if (shop.paused_at) return { error: 'Your shop is paused, so nobody can buy.' };
  const choices = (await itemsOf(shop.id)).flatMap((i) => i.sizes.filter((s) => s.left > 0).map((s) => ({ i, size: s.size })));
  if (!choices.length) return { error: 'Everything is finished. Add stock and try again.' };
  const { i, size } = choices[randomInt(choices.length)];
  const buyer = BUYERS[randomInt(BUYERS.length)];
  const areas = await areasOf(shop.id);
  const area = areas.length ? areas[randomInt(areas.length)] : null;
  const place = area?.area ?? 'I will pick it up';
  const bargained = i.lowest < i.price && randomInt(2) === 1;
  const price = bargained ? i.price - Math.floor((i.price - i.lowest) / 200) * 100 : i.price;
  const total = price + (area?.charge ?? 0);
  const app = (['wa', 'tg', 'ig'] as const)[randomInt(3)];
  const sold = await recordPaidSale(
    shop.id,
    { buyer, phone: '', address: '', app, appUser: `test-${buyer}`, gift: randomInt(4) === 0, itemId: i.id, size, quantity: 1, price, area, test: true },
    [
      ['buyer', `Hi, is the ${i.name.toLowerCase()} still available${size === 'one' ? '' : ` in ${size}`}?`],
      ['agent', `Yes, we have it. ${naira(i.price)}. Where should we bring it?`],
      ['buyer', bargained ? `${place}. Can you do something for me?` : place],
      ['agent', `${naira(total)} for everything${area ? ', delivery included' : ', and you can pick it up at the shop'}.`],
      ['event', `Payment of ${naira(total)} confirmed`],
      ['agent', 'We have your payment, thank you! We are getting it ready now.'],
    ],
  );
  fresh();
  return sold ? { done: `${buyer} just bought ${i.name}. ${naira(total)}.` } : { error: 'Somebody else got the last one first. Try again.' };
}
