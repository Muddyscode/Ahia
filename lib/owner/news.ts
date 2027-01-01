import 'server-only';
import { MOST_TRIES, tryStuck } from '@/lib/agent/answer';
import { all, run } from '@/lib/db';
import { naira } from '@/lib/money';
import { refundOf } from '@/lib/orders';
import { askLeavers } from '@/lib/leavers';
import { followReady } from '@/lib/ready';
import { tellRiders } from '@/lib/riders';
import { savedLines, savedOf } from '@/lib/saved';
import { lastWeek, missedToday, soldToday } from '@/lib/shop-data';
import { deliverToOwner, lookAtShops, sayToOwner } from './chat';
import type { Desk } from './rules';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const and = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** What is waiting for the owner in one shop, in a few words. */
function needs(d: Desk) {
  const of = (s: string) => d.orders.filter((o) => o.status === s).length;
  const questions = d.lessons.filter((l) => !l.answer).length;
  return [
    of('paid') && `${count(of('paid'), 'order')} to pack`, of('refund_asked') && `${count(of('refund_asked'), 'refund')} to decide`, questions && `${count(questions, 'question')} to answer`,
  ].filter(Boolean) as string[];
}

async function shopReport(d: Desk, when: 'today' | 'week', name: boolean) {
  const lines: string[] = [];
  if (when === 'week') {
    const { days, best } = await lastWeek(d.shop.id);
    const total = days.reduce((t, x) => t + x.sold, 0);
    const top = days.reduce((a, b) => (b.sold > a.sold ? b : a));
    lines.push(total ? `${naira(total)} sold in the last 7 days. The best day was ${top.day}, with ${naira(top.sold)}.` : 'Nothing sold in the last 7 days.');
    if (best.length) lines.push(`Sold best: ${and(best.slice(0, 3).map((b) => `${b.name} (${b.sold})`))}.`);
  } else {
    const [sold, missed] = await Promise.all([soldToday(d.shop.id), missedToday(d.shop.id)]);
    lines.push(d.sums.orders ? `${count(d.sums.orders, 'paid order')} today, ${naira(d.sums.sold)}. ${naira(d.sums.yours)} is yours after charges.` : 'No paid orders today.');
    if (sold.length) lines.push(`Sold: ${and(sold.map((s) => `${s.sold} x ${s.name}`))}.`);
    const finished = d.items.filter((i) => i.sizes.every((s) => !s.left)).map((i) => i.name);
    if (finished.length) lines.push(`Finished: ${and(finished.slice(0, 5))}${finished.length > 5 ? `, and ${finished.length - 5} more` : ''}.`);
    if (missed.length) lines.push(`People asked for ${and(missed)}, which you do not have.`);
  }
  lines.push(...savedLines(await savedOf(d.shop.id, when === 'week' ? 6 : 0)));
  const waiting = needs(d);
  if (waiting.length) lines.push(`Waiting for you: ${and(waiting)}.`);
  return (name ? `${d.shop.name}\n` : '') + lines.join('\n');
}
/** Every figure comes from the records. No model writes any of this. */
export const report = async (shops: Desk[], when: 'today' | 'week') => (await Promise.all(shops.map((d) => shopReport(d, when, shops.length > 1)))).join('\n\n');

/** Only what cannot go on without the owner: a buyer waiting for an answer, a refund to decide, a chat that got stuck. */
export async function alerts(ownerId: string) {
  const { shops } = await lookAtShops(ownerId);
  const many = shops.length > 1;
  const found: [what: string, line: string][] = [];
  for (const d of shops) {
    const from = many ? `${d.shop.name}: ` : '';
    for (const l of d.lessons) if (!l.answer) found.push([`question:${l.id}`, `${from}a buyer is waiting for an answer. “${l.question}” What should I tell them?`]);
    for (const o of d.orders) if (o.status === 'refund_asked') found.push([`refund:${o.id}:${o.refund_reason}`, `${from}order ${o.number} needs a refund decision: ${naira(refundOf(o))} for ${o.buyer}.${o.refused === 'buyer' ? ` The ${naira(o.delivery)} for delivery stays with the rider.` : ''}${o.refund_reason ? ` “${o.refund_reason}”` : ''} Should I send it back?`]);
    for (const o of d.orders) if (o.twice) found.push([`twice:${o.id}`, `${from}${o.buyer} paid twice for order ${o.number}, and Bachs cannot send the second ${naira(o.twice_paid ?? o.goods_total + o.delivery)} back by itself. Please return it to them.`]);
    for (const o of d.orders) if (o.status === 'packed' && o.ready_asked_at) {
      if (o.ready_at) found.push([`ready:${o.id}`, `${from}${o.buyer} can receive order ${o.number} now. The rider can go.`]);
      else if (o.ready_note) found.push([`later:${o.id}:${o.ready_note}`, `${from}${o.buyer} cannot receive order ${o.number} now. They said: “${o.ready_note}” Keep the rider back, and I will tell you when they are ready.`]);
      else if (o.held_at) found.push([`quiet:${o.id}:${o.ready_times}`, `${from}${o.buyer} has not answered about order ${o.number}, so I have put it on hold. Keep the rider back. You can still send it if you know that they are there.`]);
    }
    const stuck = await run<{ id: string; buyer: string; last: string; body: string }>(
      `select c.id, c.buyer, m.id::text as last, m.body from chats c join lateral (select id, body from messages where chat_id = c.id and who = 'buyer' order by id desc limit 1) m on true
       where c.shop_id = $1 and c.stuck and c.tries >= $2 and not c.taken_over and c.app <> 'try'`, [d.shop.id, MOST_TRIES]);
    for (const c of stuck) found.push([`stuck:${c.id}:${c.last}`, `${from}I could not answer ${c.buyer || 'a buyer'}, who wrote “${c.body.slice(0, 200)}”. Please reply to them from Chats on your dashboard.`]);
  }
  const message = await all(async (q) => {
    const fresh: string[] = [];
    for (const [what, line] of found) if ((await q('insert into owner_told values ($1, $2) on conflict do nothing returning what', [ownerId, what])).length) fresh.push(line[0].toUpperCase() + line.slice(1));
    if (!fresh.length) return null;
    return (await q<{ id: string }>(`insert into owner_messages (owner_id, who, body) values ($1, 'ahia', $2) returning id::text`, [ownerId, fresh.join('\n\n')]))[0].id;
  });
  if (message) await deliverToOwner(message);
}

/** The end-of-day report, once a day, from the hour the owner chose. */
export async function endOfDay(now = new Date()) {
  const due = await run<{ owner_id: string }>(
    `update owner_chats set reported_on = ($1::timestamptz at time zone 'Africa/Lagos')::date
     where extract(hour from $1::timestamptz at time zone 'Africa/Lagos') >= report_hour
       and (reported_on is null or reported_on < ($1::timestamptz at time zone 'Africa/Lagos')::date) returning owner_id`, [now]);
  for (const { owner_id } of due) {
    const { shops } = await lookAtShops(owner_id);
    if (shops.length) await sayToOwner(owner_id, `Your day.\n${await report(shops, 'today')}`);
  }
}

const shared = globalThis as { ahiaTelling?: boolean };
/** Runs every few seconds while the site is up. Owners who never opened their chat with Ahia are left alone. */
export async function tellOwners() {
  if (shared.ahiaTelling) return;
  shared.ahiaTelling = true;
  try {
    await endOfDay();
    await tryStuck();
    await followReady();
    await askLeavers();
    await tellRiders();
    for (const { owner_id } of await run<{ owner_id: string }>('select owner_id from owner_chats')) await alerts(owner_id);
  } finally {
    shared.ahiaTelling = false;
  }
}
