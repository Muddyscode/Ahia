import 'server-only';
import { waysToPay } from './bachs';
import { run } from './db';
import type { ToPay, Ways } from './pay-text';
import { sendTelegram } from './telegram-api';

/** What an open order needs to be paid, or null once its time is up. */
export const toPay = async (orderId: string) =>
  (await run<ToPay & { test: boolean }>(
    `select o.goods_total + o.delivery as total, o.area, o.address, o.phone, o.test, trim(to_char(o.hold_until at time zone 'Africa/Lagos', 'FMHH12:MI am')) as until,
       (select json_agg(json_build_object('name', l.name, 'size', l.size, 'quantity', l.quantity)) from order_lines l where l.order_id = o.id) as lines
     from orders o where o.id = $1 and o.status = 'waiting' and o.hold_until > now()`, [orderId])).at(0) ?? null;
export type Payment = { id: string; order: ToPay & { test: boolean }; ways: Ways | null };

type Out = { id: string; body: string; order_id: string | null; shown: string[]; app: string; app_user: string; shop_id: string; shop: string };

/** Sends one saved message to the buyer's app. A message that will not go stays marked, so the owner can send it again. */
export async function deliver(messageId: string) {
  const [m] = await run<Out>(
    `select m.id::text, m.body, m.order_id, m.shown, c.app, c.app_user, c.shop_id, s.name as shop
     from messages m join chats c on c.id = m.chat_id join shops s on s.id = c.shop_id where m.id = $1`, [messageId]);
  if (!m) return false;
  let sent = true;
  try {
    const order = m.order_id ? await toPay(m.order_id) : null;
    // Made before the message goes out, so everything needed to pay is already in it.
    const payment: Payment | null = order && { id: m.order_id!, order, ways: await waysToPay(m.order_id!) };
    if (m.app === 'tg') await sendTelegram(m, payment);
  } catch (e) {
    sent = false;
    console.error('Could not send:', e instanceof Error ? e.message : e);
  }
  await run('update messages set failed = $2 where id = $1', [messageId, !sent]);
  return sent;
}
/** The apps we can really write to today. */
export const CAN_SEND = (app: string) => app === 'tg' && Boolean(process.env.TELEGRAM_BOT_TOKEN);

/** Something fixed that a buyer should know, such as "Your order is on its way". Goes out even when the owner has the chat. */
export async function sayToBuyer(chatId: string, body: string) {
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body) values ($1, 'agent', $2) returning id::text`, [chatId, body]);
  await run('update chats set changed_at = now() where id = $1', [chatId]);
  return deliver(m.id);
}
