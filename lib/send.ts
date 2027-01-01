import 'server-only';
import { inPidgin } from './agent/rules';
import { waysToPay } from './bachs';
import { run } from './db';
import { SITE_URL } from './env';
import type { ToPay, Ways } from './pay-text';
import { sendTelegram } from './telegram-api';

/** What an open order needs to be paid, or null once its time is up. */
export const toPay = async (orderId: string) =>
  (await run<ToPay & { test: boolean; key: string | null }>(
    `select o.goods_total + o.delivery as total, o.goods_total as goods, o.delivery, o.area, o.address, o.phone, o.test, o.checkout_key as key, trim(to_char(o.hold_until at time zone 'Africa/Lagos', 'FMHH12:MI am')) as until,
       (select json_agg(json_build_object('name', l.name, 'size', l.size, 'quantity', l.quantity)) from order_lines l where l.order_id = o.id) as lines
     from orders o where o.id = $1 and o.status = 'waiting' and o.hold_until > now()`, [orderId])).at(0) ?? null;
/** `checkout` is the page where the buyer chooses and pays. Nothing else is shown beside it, so nobody pays twice. */
export type Payment = { id: string; order: ToPay & { test: boolean }; ways: Ways | null; checkout?: string };
export const checkoutLink = (key: string) => `${SITE_URL}/checkout/${key}`;

type Out = { id: string; body: string; chat_id: string; order_id: string | null; shown: string[]; app: string; app_user: string; shop_id: string; shop: string };

/** Sends one saved message to the buyer's app. A message that will not go stays marked, so the owner can send it again. */
export async function deliver(messageId: string, soon = 4000) {
  const [m] = await run<Out>(
    `select m.id::text, m.body, m.chat_id, m.order_id, m.shown, c.app, c.app_user, c.shop_id, s.name as shop
     from messages m join chats c on c.id = m.chat_id join shops s on s.id = c.shop_id where m.id = $1`, [messageId]);
  if (!m) return false;
  let sent = true;
  try {
    const order = m.order_id ? await toPay(m.order_id) : null;
    if (!order) {
      if (m.app === 'tg') await sendTelegram(m, null);
    } else if (order.key) {
      if (m.app === 'tg') await sendTelegram(m, { id: m.order_id!, order, ways: null, checkout: checkoutLink(order.key) });
    } else {
      // Made before the message goes out, so everything needed to pay is already in it.
      const making = waysToPay(m.order_id!);
      const late = m.app === 'tg' && (await Promise.race([making.then(() => false, () => false), new Promise<true>((r) => setTimeout(r, soon, true))]));
      const say = late ? wordsFor(await run<{ who: string; body: string }>(`select who, body from (select id, who, body from messages where chat_id = $1 and who = 'buyer' order by id desc limit 20) m order by id`, [m.chat_id])) : null;
      // Bachs is slow. The buyer hears from us now, and gets the payment as soon as it is there.
      if (say) await sendTelegram({ ...m, body: `${m.body}\n\n${say.wait}` }, null);
      try {
        const payment: Payment = { id: m.order_id!, order, ways: await making };
        if (m.app === 'tg') await sendTelegram(say ? { ...m, body: '', shown: [] } : m, payment);
      } catch (e) {
        if (say) await sendTelegram({ ...m, body: say.sorry, shown: [] }, null);
        throw e;
      }
    }
  } catch (e) {
    sent = false;
    console.error('Could not send:', e instanceof Error ? e.message : e);
  }
  await run('update messages set failed = $2 where id = $1', [messageId, !sent]);
  return sent;
}
const wordsFor = (talk: { who: string; body: string }[]) => (inPidgin(talk)
  ? { wait: 'Your payment details dey come, one minute.', sorry: 'Sorry o, the payment details never come. Abeg message us here make we send am again.' }
  : { wait: 'Your payment details are coming, one moment.', sorry: 'Sorry, we could not get your payment details. Send us a message here and we will try again.' });
/** The apps we can really write to today. */
export const CAN_SEND = (app: string) => app === 'tg' && Boolean(process.env.TELEGRAM_BOT_TOKEN);

/** Something fixed that a buyer should know, such as "Your order is on its way". Goes out even when the owner has the chat. */
export async function sayToBuyer(chatId: string, body: string) {
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body) values ($1, 'agent', $2) returning id::text`, [chatId, body]);
  await run('update chats set changed_at = now() where id = $1', [chatId]);
  return deliver(m.id);
}
