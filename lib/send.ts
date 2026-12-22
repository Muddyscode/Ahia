import 'server-only';
import { run } from './db';
import { sendTelegram } from './telegram-api';

type Out = { id: string; body: string; order_id: string | null; shown: string[]; app: string; app_user: string; shop_id: string; shop: string };

/** Sends one saved message to the buyer's app. A message that will not go stays marked, so the owner can send it again. */
export async function deliver(messageId: string) {
  const [m] = await run<Out>(
    `select m.id::text, m.body, m.order_id, m.shown, c.app, c.app_user, c.shop_id, s.name as shop
     from messages m join chats c on c.id = m.chat_id join shops s on s.id = c.shop_id where m.id = $1`, [messageId]);
  if (!m) return false;
  let sent = true;
  try {
    if (m.app === 'tg') await sendTelegram(m);
  } catch (e) {
    sent = false;
    console.error('Could not send:', e instanceof Error ? e.message : e);
  }
  await run('update messages set failed = $2 where id = $1', [messageId, !sent]);
  return sent;
}
/** The apps we can really write to today. */
export const CAN_SEND = (app: string) => app === 'tg' && Boolean(process.env.TELEGRAM_BOT_TOKEN);
