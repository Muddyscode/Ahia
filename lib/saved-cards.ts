import 'server-only';
import { all, run, type Run } from './db';
import type { Card } from './pay-text';
import { HOLD_MINUTES } from './payments';

/**
 * Paying with a card that Bachs keeps, by saying yes in the chat. The rules:
 * - A card is kept only when the buyer chose the button that says so.
 * - It belongs to one buyer's chat with one shop. Another person, or the same person at another shop, cannot use it.
 * - A yes is for one order, one amount and one card, all named in the message right before it. It works once.
 * - Only code decides what a yes is, never the model.
 * - When the bank says no, nothing is taken and the buyer gets the other ways to pay.
 */

/** The most that a kept card pays in one day in one chat. Whoever holds the phone can say yes, so there is an end to it. Above this, they type the card. */
export const CARD_MOST_A_DAY = 100_000;
/** After this many refusals in a row the card is forgotten, so that nobody is asked for a yes that never works. */
const MOST_DECLINES = 2;

export const cardOf = async (chatId: string) => (await run<Card>('select brand, last4 from saved_cards where chat_id = $1', [chatId])).at(0) ?? null;

export const keepCard = (chatId: string, card: Card & { customer: string; test: boolean }) =>
  run(`insert into saved_cards (chat_id, customer_id, brand, last4, test) values ($1, $2, $3, $4, $5)
       on conflict (chat_id) do update set customer_id = excluded.customer_id, brand = excluded.brand, last4 = excluded.last4, test = excluded.test, declines = 0, created_at = now()`,
  [chatId, card.customer, card.brand, card.last4, card.test]);
export const forgetCard = (chatId: string, q: Run = run) => q('delete from saved_cards where chat_id = $1', [chatId]);

/** Notes what the buyer is about to be asked, and returns the card to name. Null when this order has to be paid another way. */
export async function askForYes(orderId: string): Promise<Card | null> {
  const [card] = await run<Card>(
    `with asked as (
       insert into checkouts (order_id, way, minutes, customer_id, price)
       select o.id, 'card', $2, s.customer_id, o.goods_total + o.delivery
       from orders o join chats c on c.id = o.chat_id join saved_cards s on s.chat_id = c.id and s.test = o.test
       where o.id = $1 and c.app = 'tg' and o.status = 'waiting' and o.hold_until > now()
         and o.goods_total + o.delivery + coalesce((select sum(k.price) from checkouts k join orders p on p.id = k.order_id
               where p.chat_id = c.id and k.yes_at > now() - interval '1 day' and k.over_at is null), 0) <= $3
         -- While one charge has no result yet, a second yes could pay twice for what they see as one order.
         and not exists (select 1 from checkouts k join orders p on p.id = k.order_id where p.chat_id = c.id and k.yes_at is not null and k.paid_at is null and k.over_at is null)
       on conflict (order_id, way) do update set customer_id = excluded.customer_id, price = excluded.price, asked_id = null, seen_id = null
         where checkouts.yes_at is null and checkouts.over_at is null
       returning customer_id)
     select s.brand, s.last4 from saved_cards s join asked a on a.customer_id = s.customer_id`, [orderId, HOLD_MINUTES, CARD_MOST_A_DAY]);
  return card ?? null;
}
/** The question has reached the buyer. `seen` is the number their app gave it. */
export const asked = (orderId: string, messageId: string, seen: number | undefined) =>
  run(`update checkouts set asked_id = $2, seen_id = $3 where order_id = $1 and way = 'card' and yes_at is null`, [orderId, messageId, seen ?? null]);

const CORE = ['yes', 'yess', 'yesss', 'yeah', 'yea', 'yep', 'yup', 'pay', 'use', 'go ahead', 'do it'];
const AROUND = ['ok', 'okay', 'sure', 'oya', 'please', 'pls', 'plz', 'abeg', 'o', 'oh', 'sir', 'ma', 'now', 'it', 'am', 'the', 'my', 'that', 'with', 'from', 'saved', 'card', 'thanks', 'thank', 'you'];
/** Whether a message is a plain yes and nothing else. "Yes but make it 44", "yes?" and a lone "ok" are not: money moves on this. */
export function isYes(message: string) {
  const text = message.toLowerCase();
  if (/[?\d]/.test(text)) return false;
  const words = ` ${text.replace(/[^\p{L}]+/gu, ' ').trim()} `;
  if (!CORE.some((w) => words.includes(` ${w} `))) return false;
  return words.replace(/ go ahead /g, ' ').replace(/ do it /g, ' ').split(' ').every((w) => !w || CORE.includes(w) || AROUND.includes(w));
}

/**
 * The order that the buyer has just said yes to, if that is what they did. The question has to be the last thing we said, everything
 * they wrote since has to be a yes, and it has to be written after the question reached them.
 */
export async function yesIn(chatId: string): Promise<{ order: string; last: string } | null> {
  const [k] = await run<{ order_id: string; asked_id: string; seen_id: string }>(
    `select k.order_id, k.asked_id::text, k.seen_id::text from checkouts k join orders o on o.id = k.order_id
     where o.chat_id = $1 and o.status = 'waiting' and k.way = 'card' and k.yes_at is null and k.over_at is null and k.seen_id is not null
       and k.asked_id = (select max(id) from messages where chat_id = $1 and who <> 'buyer')`, [chatId]);
  if (!k) return null;
  const said = await run<{ id: string; body: string; outside_id: string | null }>(`select id::text, body, outside_id from messages where chat_id = $1 and who = 'buyer' and id > $2 order by messages.id`, [chatId, k.asked_id]);
  const after = said.filter((m) => /^\d+$/.test(m.outside_id ?? '') && BigInt(m.outside_id!) > BigInt(k.seen_id));
  return said.length && after.length === said.length && said.every((m) => isYes(m.body)) ? { order: k.order_id, last: said.at(-1)!.id } : null;
}

/** Uses up the yes. True for one caller only, whatever is tapped or written twice, and only while order, amount and card are still what was asked. */
export const claimYes = (orderId: string, chatId: string) => all(async (q) => {
  // Locked first, so the order cannot close or change while the yes is taken.
  const [o] = await q<{ total: number }>(`select goods_total + delivery as total from orders where id = $1 and chat_id = $2 and status = 'waiting' and hold_until > now() for update`, [orderId, chatId]);
  if (!o) return false;
  const [k] = await q(
    `update checkouts k set yes_at = now(), checked_at = now() from saved_cards s
     where k.order_id = $1 and k.way = 'card' and k.yes_at is null and k.over_at is null and k.price = $3 and s.chat_id = $2 and s.customer_id = k.customer_id returning 1`, [orderId, chatId, o.total]);
  // The goods stay aside until the bank has answered.
  if (k) await q('update orders set hold_until = greatest(hold_until, now() + make_interval(mins => $2)) where id = $1', [orderId, HOLD_MINUTES]);
  return Boolean(k);
});

/** They want to pay this order in another way. False when the card is being charged already. */
export const notByCard = async (orderId: string, q: Run = run) => (await q(
  `insert into checkouts (order_id, way, minutes, over_at) values ($1, 'card', $2, now())
   on conflict (order_id, way) do update set over_at = coalesce(checkouts.over_at, now()) where checkouts.yes_at is null returning 1`, [orderId, HOLD_MINUTES])).length > 0;

export type No = 'bank' | 'card gone' | 'our side';
/** The charge did not happen. Returns the chat to tell, or null when somebody was told already. */
export const cardOver = (orderId: string, why: No) => all(async (q) => {
  const [k] = await q<{ customer_id: string; chat_id: string | null }>(
    `update checkouts k set over_at = now() from orders o where o.id = k.order_id and k.order_id = $1 and k.way = 'card' and k.paid_at is null and k.over_at is null returning k.customer_id, o.chat_id`, [orderId]);
  if (!k) return null;
  if (why === 'bank') await q('update saved_cards set declines = declines + 1 where customer_id = $1', [k.customer_id]);
  if (why !== 'our side') await q('delete from saved_cards where customer_id = $1 and ($2 or declines >= $3)', [k.customer_id, why === 'card gone', MOST_DECLINES]);
  return k.chat_id;
});
export const cardWorked = (orderId: string) =>
  run(`update saved_cards s set declines = 0 from checkouts k where k.order_id = $1 and k.way = 'card' and s.customer_id = k.customer_id`, [orderId]);
