import 'server-only';
import { inPidgin } from './agent/rules';
import { cardFor, waysToPay } from './bachs';
import { run } from './db';
import { naira } from './money';
import type { Card, ToPay, Ways } from './pay-text';
import { asked } from './saved-cards';
import { sendTelegram } from './telegram-api';

/** What an open order needs to be paid, or null once its time is up. */
export const toPay = async (orderId: string) =>
  (await run<ToPay & { test: boolean }>(
    `select o.goods_total + o.delivery as total, o.area, o.address, o.phone, o.test, trim(to_char(o.hold_until at time zone 'Africa/Lagos', 'FMHH12:MI am')) as until,
       (select json_agg(json_build_object('name', l.name, 'size', l.size, 'quantity', l.quantity)) from order_lines l where l.order_id = o.id) as lines
     from orders o where o.id = $1 and o.status = 'waiting' and o.hold_until > now()`, [orderId])).at(0) ?? null;
export type Payment = { id: string; order: ToPay & { test: boolean }; ways: Ways | null; /** Ask for a yes to this card, instead of showing the ways to pay. */ card?: Card };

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
    const card = order && m.app === 'tg' ? await cardFor({ id: m.order_id!, test: order.test }).catch((e) => { console.error(e instanceof Error ? e.message : e); return null; }) : null;
    if (!order) {
      if (m.app === 'tg') await sendTelegram(m, null);
    } else if (card) {
      await asked(m.order_id!, m.id, await sendTelegram(m, { id: m.order_id!, order, ways: null, card }));
    } else {
      // Made before the message goes out, so everything needed to pay is already in it.
      const making = waysToPay(m.order_id!);
      const late = m.app === 'tg' && (await Promise.race([making.then(() => false, () => false), new Promise<true>((r) => setTimeout(r, soon, true))]));
      const say = late ? wordsFor(await talkOf(m.chat_id)) : null;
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
const talkOf = (chatId: string) => run<{ who: string; body: string }>(`select who, body from (select id, who, body from messages where chat_id = $1 and who = 'buyer' order by id desc limit 20) m order by id`, [chatId]);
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

/** The bank and the account, or the page, for an order that the saved card does not pay. On Bachs' page a bank can ask for its code. */
export async function payAnotherWay(chatId: string, orderId: string, why: 'declined' | 'asked') {
  const pidgin = inPidgin(await talkOf(chatId));
  // Its time ran out while the bank was thinking, so there is nothing left to pay here.
  if (!(await toPay(orderId))) return why === 'declined' && sayToBuyer(chatId, pidgin ? 'Your card no go through, and dem no take any money. You still want am?' : 'Your card did not go through, and nothing was taken. Do you still want it?');
  const body = why === 'asked' ? (pidgin ? 'No wahala, pay how you want.' : 'No problem, pay how you like.')
    : pidgin ? 'Your card no go through, and dem no take any money. Abeg pay here, so your bank fit ask you for code if e need am.'
    : 'Your card did not go through, and nothing was taken. Please pay here instead, where your bank can ask you for a code if it needs one.';
  const [m] = await run<{ id: string }>(`insert into messages (chat_id, who, body, order_id) values ($1, 'agent', $2, $3) returning id::text`, [chatId, body, orderId]);
  await run('update chats set changed_at = now() where id = $1', [chatId]);
  return deliver(m.id);
}
export const stillWorking = async (chatId: string) => sayToBuyer(chatId, inPidgin(await talkOf(chatId)) ? 'Your bank never answer yet. We go message you here.' : 'Your bank has not answered yet. We will message you here as soon as it does.');
export const sayTwice = (chatId: string, twice: { number: number; total: number; back: boolean }) =>
  sayToBuyer(chatId, `Order ${twice.number} was paid already, and another ${naira(twice.total)} has come in for it. ${twice.back ? 'We are sending that back to you now.' : 'We will send that back to you and message you here.'}`);
