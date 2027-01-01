import 'server-only';
import { randomBytes } from 'node:crypto';
import type { AppKey } from '@/components/icons';
import { chancesFor, offerPlan, sendPlan } from '@/lib/chances';
import { all, run } from '@/lib/db';
import { checkoutOn, TEST_MODE } from '@/lib/env';
import { CHANCES } from '@/lib/delivery';
import { isLeaver, keepReason } from '@/lib/leavers';
import { naira } from '@/lib/money';
import { changeSize, openOrder, SoldOut } from '@/lib/payments';
import { answerReady } from '@/lib/ready';
import { deliver, sayToBuyer } from '@/lib/send';
import { areasOf, itemsOf, pickupsIn, releaseUnpaid, type ShopRow } from '@/lib/shop-data';
import { askGemini } from './gemini';
import { deliveryOf } from './moments';
import { buyerPrompt } from './prompt';
import { addressOf, byCode, changedOrder, corrected, haggleAfter, picturesIn, pickupsOf, REFUNDABLE, saysTheyPaid, think, type Answered, type Ask, type Draft, type Haggle, type View } from './rules';

type ChatRow = { id: string; shop_id: string; app: AppKey | 'try'; app_user: string; buyer: string; haggle: Record<string, Haggle>; draft: Draft | null; answered_id: string; taken_over: boolean };
type Message = { id: string; who: 'buyer' | 'agent' | 'owner' | 'event'; body: string; shown: string[]; order_id: string | null };

/** Enough for any real sale, and a stop for anyone who tries to run up the shop's bill. */
const MOST_A_DAY = 80;
const CLOSED = 'We are closed for now. Please come back soon.';

async function look(chat: ChatRow): Promise<{ view: View; last: Message | undefined; planId: string | null }> {
  const [[shop], items, areas, lessons, asked, orders, held, waits, talk, leaver, pickups, mine] = await Promise.all([
    run<ShopRow>('select * from shops where id = $1', [chat.shop_id]),
    itemsOf(chat.shop_id),
    areasOf(chat.shop_id),
    run<{ question: string; answer: string }>('select question, answer from lessons where shop_id = $1 and answer is not null order by created_at', [chat.shop_id]),
    run<{ question: string }>('select l.question from lessons l join lesson_chats c on c.lesson_id = l.id where c.chat_id = $1 and l.answer is null', [chat.id]),
    run<View['orders'][number]>(
      `select o.number, o.status, o.area, o.address, o.phone, o.paid_at, o.goods_total + o.delivery as total, o.goods_total as goods,
         case when o.ready_asked_at is null or o.status <> 'packed' then null when o.ready_at is not null then 'yes' when o.ready_note <> '' then 'later' else 'asked' end as ready,
         (select json_agg(json_build_object('name', l.name, 'size', l.size, 'quantity', l.quantity)) from order_lines l where l.order_id = o.id) as lines
       from orders o where o.chat_id = $1 and o.status <> 'cancelled' order by o.created_at desc limit 5`, [chat.id]),
    run<{ item_id: string; size: string; quantity: number }>(`select l.item_id, l.size, l.quantity from order_lines l join orders o on o.id = l.order_id where o.chat_id = $1 and o.status = 'waiting'`, [chat.id]),
    run<{ what: string }>('select what from waits where chat_id = $1', [chat.id]),
    run<Message>('select * from (select id::text, who, body, shown, order_id from messages where chat_id = $1 order by messages.id desc limit 40) m order by m.id::bigint', [chat.id]),
    isLeaver(chat.id),
    pickupsIn(chat.shop_id),
    chancesFor(chat.id, chat.shop_id, chat),
  ]);
  // What this buyer already has aside is still theirs to buy.
  for (const h of held) {
    const size = items.find((i) => i.id === h.item_id)?.sizes.find((s) => s.size === h.size);
    if (size) size.left += h.quantity;
  }
  const names = new Map(items.map((i) => [i.id, i.name]));
  return {
    view: {
      shop, items, areas, pickups, checkout: checkoutOn(chat.app), chances: mine.chances, leaver, lessons, asked: asked.map((a) => a.question), orders, waits: waits.map((w) => w.what), haggle: chat.haggle, draft: chat.draft,
      talk: talk.map((m) => ({ who: m.who, body: m.body, shown: m.shown.map((id) => names.get(id) ?? 'an item we no longer sell') })),
    },
    last: talk.at(-1),
    planId: mine.planId,
  };
}

const words = (list: unknown) => (Array.isArray(list) ? list : []).map((w) => String(w ?? '').trim().toLowerCase().slice(0, 60)).filter(Boolean).slice(0, 5);

/** Saves everything one answer changes, or nothing. Returns the message to send. */
function save(chat: ChatRow, v: View, out: Answered, seen: string, planId: string | null) {
  return all(async (q) => {
    const o = out.order;
    let orderId: string | null = null;
    if (out.send_payment && o) {
      await releaseUnpaid(q, chat.id);
      const area = v.areas.find((a) => a.area === o.area);
      const delivery = deliveryOf(v, o);
      const chance = Boolean(area && delivery < area.charge);
      orderId = await openOrder(q, v.checkout ? {
        // Only the goods are settled. The rest is the buyer's to choose on the page, which starts with what they told us here.
        shopId: v.shop.id, chatId: chat.id, buyer: String(o.buyer_name || chat.buyer || 'Buyer').slice(0, 60), phone: '', area: '', address: '', courier: '', delivery: 0,
        gift: Boolean(o.gift), note: [o.when, o.note].filter(Boolean).join('. ').slice(0, 300), checkoutKey: randomBytes(18).toString('base64url'),
        lines: o.items!.map((l) => ({ itemId: byCode(v, l.id)!.id, size: l.option || 'one', quantity: l.qty, price: l.unit_price })), test: TEST_MODE || chat.app === 'try',
      } : {
        shopId: v.shop.id, chatId: chat.id, buyer: String(o.buyer_name || chat.buyer || 'Buyer').slice(0, 60), phone: String(o.phone).slice(0, 20),
        area: area?.area ?? 'Pickup', address: area ? addressOf(o) : pickupsOf(v).find((p) => p.area === o.area)?.where ?? '',
        courier: area?.courier ?? '', delivery, deliveryFull: area?.charge ?? 0, riderId: area?.rider_id, chance,
        // Paid chances are touched only when the month's own are gone.
        planId: chance && (v.chances?.used ?? 0) >= CHANCES ? planId : null, gift: Boolean(o.gift), note: [o.when, o.note].filter(Boolean).join('. ').slice(0, 300),
        lines: o.items!.map((l) => ({ itemId: byCode(v, l.id)!.id, size: l.option || 'one', quantity: l.qty, price: l.unit_price })),
        test: TEST_MODE || chat.app === 'try',
      });
    }
    // They want something else now, so the old payment must not be paid by mistake.
    else if (changedOrder(v, o)) await releaseUnpaid(q, chat.id);
    const fix = out.send_payment ? undefined : corrected(v, o);
    if (fix && o) await q(`update orders set address = $3, phone = $4 where chat_id = $1 and number = $2 and status in ('waiting', 'paid')`, [chat.id, fix.number, addressOf(o), String(o.phone).slice(0, 20)]);
    if (out.change_size) await changeSize(q, chat.id, Number(out.change_size.order), { itemId: byCode(v, out.change_size.id)!.id, from: out.change_size.from, to: out.change_size.to });
    for (const what of words(out.missing)) await q('insert into missed (shop_id, what) values ($1, $2) on conflict (shop_id, what) do update set times = missed.times + 1, last_at = now()', [v.shop.id, what]);
    for (const w of (Array.isArray(out.tell_when_back) ? out.tell_when_back : []).slice(0, 5))
      if (w?.what) await q('insert into waits (chat_id, what, item_id, size) values ($1, $2, $3, $4) on conflict do nothing', [chat.id, String(w.what).slice(0, 80), byCode(v, w.id)?.id ?? null, String(w.option ?? '').slice(0, 20)]);
    if (out.refund) await q(`update orders set status = 'refund_asked', refund_reason = $3 where chat_id = $1 and number = $2 and status = any($4)`, [chat.id, Number(out.refund.order), String(out.refund.reason).trim().slice(0, 300), REFUNDABLE]);
    // Someone who says that they paid for an open order. If no money comes, the goods did not go out on their word.
    if (saysTheyPaid(v)) await q(`update orders set claimed_at = coalesce(claimed_at, now()) where chat_id = $1 and status = 'waiting'`, [chat.id]);
    if (out.receive) await answerReady(q, chat.id, out.receive.order, out.receive.now, out.receive.when ?? '');
    if (out.why_left) await keepReason(q, chat.id, out.why_left.reason, out.why_left.said ?? '');
    if (out.more_chances === 'ask') await offerPlan(q, chat.id, chat, v.chances!);
    if (out.more_chances === 'yes' && planId) await q('update chance_plans set yes_at = coalesce(yes_at, now()) where id = $1', [planId]);
    if (out.price_for) {
      const [old] = await q<{ id: string }>('update lessons set times_asked = times_asked + 1 where shop_id = $1 and answer is null and lower(place) = lower($2) returning id', [v.shop.id, out.price_for]);
      const [lesson] = old ? [old] : await q<{ id: string }>('insert into lessons (shop_id, question, place) values ($1, $2, $3) returning id', [v.shop.id, `How much does your rider charge to ${out.price_for}, and what is the lowest they would take?`, out.price_for]);
      await q('insert into lesson_chats values ($1, $2) on conflict do nothing', [lesson.id, chat.id]);
    }
    if (out.ask_owner) {
      const question = String(out.ask_owner).slice(0, 300);
      const [old] = await q<{ id: string }>('update lessons set times_asked = times_asked + 1 where shop_id = $1 and answer is null and lower(question) = lower($2) returning id', [v.shop.id, question]);
      const [lesson] = old ? [old] : await q<{ id: string }>('insert into lessons (shop_id, question) values ($1, $2) returning id', [v.shop.id, question]);
      await q('insert into lesson_chats values ($1, $2) on conflict do nothing', [lesson.id, chat.id]);
    }
    const [m] = await q<{ id: string }>(`insert into messages (chat_id, who, body, shown, order_id) values ($1, 'agent', $2, $3, $4) returning id::text`,
      [chat.id, out.reply.trim(), picturesIn(v, out).map((i) => i.id), orderId]);
    await q('update chats set haggle = $2, draft = coalesce($3, draft), buyer = $4, answered_id = $5, stuck = false, tries = 0, changed_at = now() where id = $1',
      [chat.id, JSON.stringify(haggleAfter(v, out)), o ? JSON.stringify(o) : null, String(o?.buyer_name || chat.buyer).slice(0, 60), seen]);
    return m.id;
  });
}

/** Says something fixed, with no model. */
async function sayPlain(chatId: string, body: string, seen: string) {
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body) values ($1, 'agent', $2) returning id::text`, [chatId, body]);
  await run('update chats set answered_id = $2, stuck = false, tries = 0, changed_at = now() where id = $1', [chatId, seen]);
  return m.id;
}

async function answerOnce(chat: ChatRow, ask: Ask): Promise<{ id: string; plan?: string } | null> {
  for (let again = 0; ; again++) {
    const { view, last, planId } = await look(chat);
    if (!last || BigInt(last.id) <= BigInt(chat.answered_id)) return null;
    if (view.shop.paused_at || view.shop.stopped_at) {
      // Someone who has just paid must still hear that the money came in.
      if (last.who !== 'event' || !last.order_id) return { id: await sayPlain(chat.id, CLOSED, last.id) };
    }
    const [{ n }] = await run<{ n: number }>(`select count(*)::int as n from messages where chat_id = $1 and who = 'agent' and at > now() - interval '1 day'`, [chat.id]);
    if (n >= MOST_A_DAY) throw new Error('Too many messages in one day');
    const now = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Lagos' }).format(new Date());
    try {
      const out = await think(view, buyerPrompt(view, now), ask);
      return { id: await save(chat, view, out, last.id, planId), plan: out.more_chances === 'yes' ? planId ?? undefined : undefined };
    } catch (e) {
      // Another buyer took the last one while this answer was being written. Look again and answer afresh.
      if (e instanceof SoldOut && again < 2) continue;
      if (last.who === 'event' && last.order_id) return { id: await sayPlain(chat.id, 'We have your payment, thank you! We will message you here about the rest.', last.id) };
      throw e;
    }
  }
}

export type Tools = { ask?: Ask; pause?: number };

/**
 * Answers whatever is waiting in a chat. Call it after every new message. Messages sent close together get one answer,
 * and two calls at once never answer twice, because only one of them gets the chat.
 */
export async function answer(chatId: string, { ask = askGemini, pause = 1500 }: Tools = {}) {
  for (;;) {
    const [mine] = await run<{ id: string }>(
      `update chats set busy_until = now() + interval '3 minutes' where id = $1 and not taken_over and (busy_until is null or busy_until < now()) returning id`, [chatId]);
    if (!mine) return;
    let failed = false;
    try {
      await new Promise((r) => setTimeout(r, pause));
      const [chat] = await run<ChatRow>('select id, shop_id, app, app_user, buyer, haggle, draft, answered_id::text, taken_over from chats where id = $1', [chatId]);
      if (chat.taken_over) return;
      const message = await answerOnce(chat, ask);
      if (message) await deliver(message.id);
      if (message?.plan) await sendPlan(message.plan);
    } catch (e) {
      failed = true;
      console.error('Agent could not answer:', e instanceof Error ? e.message : e);
      await run('update chats set stuck = true, tries = tries + 1, changed_at = now() where id = $1', [chatId]);
    } finally {
      await run('update chats set busy_until = null where id = $1', [chatId]);
    }
    if (failed) return;
    // Anything that came in while we were writing?
    const [more] = await run(`select 1 from messages m join chats c on c.id = m.chat_id where c.id = $1 and m.id > c.answered_id and m.who in ('buyer', 'event') limit 1`, [chatId]);
    if (!more) return;
  }
}

/** After this many failures in a row, the owner is told. */
export const MOST_TRIES = 4;
/** Google is sometimes busy for a minute or two. A buyer should not have to write again because of it. */
export async function tryStuck(tools: Tools = { pause: 0 }) {
  const stuck = await run<{ id: string }>(`select id from chats where stuck and not taken_over and tries < $1 and changed_at < now() - interval '15 seconds' and changed_at > now() - interval '1 day' limit 20`, [MOST_TRIES]);
  for (const { id } of stuck) await answer(id, tools);
}

/** The owner has answered a question. Everyone who asked gets it, in the shop's own words. */
export async function passOn(shopId: string, lessonId: string, tools?: Tools) {
  const [lesson] = await run<{ question: string; answer: string }>('select question, answer from lessons where id = $1 and shop_id = $2 and answer is not null', [lessonId, shopId]);
  if (!lesson) return;
  const chats = await run<{ chat_id: string }>('delete from lesson_chats where lesson_id = $1 returning chat_id', [lessonId]);
  for (const { chat_id } of chats) {
    await run(`insert into messages (chat_id, who, body) values ($1, 'event', $2)`, [chat_id, `The answer to “${lesson.question}” is: ${lesson.answer}`]);
    await answer(chat_id, tools);
  }
}

/** The owner has put a charge on a new area. Buyers who were waiting for it get it, and the question to the owner is closed. */
export async function tellNewArea(shopId: string, areaId: string, tools?: Tools) {
  const [area] = await run<{ area: string; charge: number }>('select area, charge from delivery_areas where id = $1 and shop_id = $2', [areaId, shopId]);
  if (!area) return;
  const named = plain(area.area);
  for (const l of await run<{ id: string; place: string }>('select id, place from lessons where shop_id = $1 and answer is null and place is not null', [shopId])) {
    if (!plain(l.place).some((w) => named.includes(w))) continue;
    const chats = await run<{ chat_id: string }>('delete from lesson_chats where lesson_id = $1 returning chat_id', [l.id]);
    await run('delete from lessons where id = $1', [l.id]);
    for (const { chat_id } of chats) {
      await run(`insert into messages (chat_id, who, body) values ($1, 'event', $2)`, [chat_id, `Delivery to ${l.place} has a price now. It is under DELIVERY as ${area.area}: ${naira(area.charge)}. Give it to them.`]);
      await answer(chat_id, tools);
    }
  }
}

const plain = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['litre', 'litres', 'size', 'pair', 'plate', 'the', 'and', 'with'].includes(w));

/** Keeps the promise to message people when something comes in. Call it after stock goes up. */
export async function tellWaiting(shopId: string) {
  const waits = await run<{ id: string; chat_id: string; what: string; item_id: string | null; size: string }>(
    'select w.* from waits w join chats c on c.id = w.chat_id where c.shop_id = $1', [shopId]);
  if (!waits.length) return;
  const items = await itemsOf(shopId);
  for (const w of waits) {
    const wanted = plain(w.what);
    const item = items.find((i) => (w.item_id ? i.id === w.item_id : wanted.length > 0 && wanted.every((x) => plain(i.name).includes(x))) && i.sizes.some((s) => s.left > 0 && (!w.size || s.size === w.size)));
    if (!item || !(await run('delete from waits where id = $1 returning id', [w.id])).length) continue;
    await sayToBuyer(w.chat_id, `The ${item.name}${w.size ? ` in size ${w.size}` : ''} you asked for is in now, ${naira(item.price)}. Do you still want it?`);
  }
}
