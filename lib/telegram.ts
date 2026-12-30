import 'server-only';
import { answer, finishCard } from './agent/answer';
import { BACHS_ON } from './bachs';
import { run } from './db';
import { TEST_MODE } from './env';
import { confirmPayment } from './payments';
import { connectTelegram, ownerOf, readOwner } from './owner/chat';
import { claimYes, notByCard } from './saved-cards';
import { payAnotherWay } from './send';
import { telegram } from './telegram-api';

type Person = { id: number; first_name?: string; last_name?: string };
export type Update = {
  update_id: number;
  message?: { message_id: number; from?: Person; chat: { id: number; type: string }; text?: string; caption?: string; forward_origin?: unknown };
  callback_query?: { id: string; from: Person; data?: string };
};
/** What is left to do after an update is saved: the slow part, answering. */
type Later = (() => Promise<void>) | null;

const say = (person: string, text: string): Later => async () => { await telegram('sendMessage', { chat_id: person, text }); };

async function chatWith(shopId: string, person: string, from: Person) {
  const name = [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 60);
  const [chat] = await run<{ id: string }>(
    `insert into chats (shop_id, app, app_user, buyer) values ($1, 'tg', $2, $3) on conflict (shop_id, app, app_user) do update set changed_at = now() returning id`, [shopId, person, name]);
  return chat.id;
}

/** Saves one update from Telegram. Seeing the same one twice does no harm. */
export async function receive(u: Update): Promise<Later> {
  if (u.callback_query) {
    const { id, from, data } = u.callback_query;
    const [, what, order] = /^(pay|card|ways):([0-9a-f-]{36})$/.exec(data ?? '') ?? [];
    if (order && what !== 'pay') {
      const [its] = await run<{ id: string }>(`select c.id from orders o join chats c on c.id = o.chat_id where o.id = $1 and o.status = 'waiting' and c.app = 'tg' and c.app_user = $2`, [order, String(from.id)]);
      const open = its && (what === 'card' ? await claimYes(order, its.id) : await notByCard(order));
      return async () => {
        await telegram('answerCallbackQuery', { callback_query_id: id, text: !open ? 'This payment is no longer open' : what === 'card' ? 'Paying now' : '' }).catch(() => {});
        if (!open) return;
        if (what === 'ways') await payAnotherWay(its.id, order, 'asked');
        else {
          await finishCard(its.id, order);
          await answer(its.id, { pause: 0 });
        }
      };
    }
    // Stands in for Bachs while there is no key, and only for the person the order belongs to.
    const [mine] = TEST_MODE && !BACHS_ON && order
      ? await run(`select 1 from orders o join chats c on c.id = o.chat_id where o.id = $1 and o.test and c.app = 'tg' and c.app_user = $2`, [order, String(from.id)]) : [];
    const chat = mine ? await confirmPayment(order!) : null;
    return async () => {
      await telegram('answerCallbackQuery', { callback_query_id: id, text: chat ? 'Payment received' : 'This payment is no longer open' }).catch(() => {});
      if (chat) await answer(chat, { pause: 0 });
    };
  }

  const m = u.message;
  if (!m?.from || m.chat.type !== 'private') return null;
  const person = String(m.from.id);
  const owners = /^\/start owner_([0-9a-f]{32})\s*$/.exec(m.text ?? '');
  if (owners) {
    const owner = await connectTelegram(owners[1], person);
    return owner ? null : say(person, 'That link is too old, or it was used already. Get a new one on your dashboard.');
  }
  const start = /^\/start(?:\s+([A-Za-z0-9_-]+))?\s*$/.exec(m.text ?? '');
  if (start) {
    // The link on a shop page: the shop's name, and the item they tapped if any.
    const [slug, item] = (start[1] ?? '').split('__');
    const [shop] = await run<{ id: string }>('select id from shops where slug = $1 and opened_at is not null', [slug]);
    if (!shop) return say(person, 'Hello! Open the link of the shop you want, and we will take it from there.');
    await run('insert into telegram_people values ($1, $2) on conflict (person) do update set shop_id = excluded.shop_id', [person, shop.id]);
    const chat = await chatWith(shop.id, person, m.from);
    const [seen] = item ? await run<{ name: string }>(`select name from items where shop_id = $1 and removed_at is null and left(id::text, 8) = $2`, [shop.id, item]) : [];
    await run(`insert into messages (chat_id, who, body, outside_id) values ($1, 'event', $2, $3) on conflict do nothing`,
      [chat, seen ? `The buyer came from the shop page, where they tapped “Ask or buy” on ${seen.name}.` : 'The buyer opened the chat from the shop page.', String(m.message_id)]);
    return () => answer(chat, { pause: 0 });
  }

  if (/^\/manage\b/.test(m.text ?? '')) {
    // Owners who opened a shop as a buyer come back to their own desk with this.
    await run('delete from telegram_people where person = $1', [person]);
    return say(person, (await ownerOf(person)) ? 'You are back with your own shop. What should I do?' : 'Connect your shop from your dashboard first.');
  }

  const [now] = await run<{ shop_id: string }>('select shop_id from telegram_people where person = $1', [person]);
  const owner = now ? null : await ownerOf(person);
  if (owner) return readOwner(owner, m.text ?? '', `${person}:${m.message_id}`);
  if (!now) return say(person, 'Hello! Open the link of the shop you want, and we will take it from there.');
  const chat = await chatWith(now.shop_id, person, m.from);
  const text = m.text ?? ['[The buyer sent something that is not text, such as a picture or a voice note. You cannot see it.]', m.caption].filter(Boolean).join(' ');
  // Someone else's words. A yes in them is not this buyer's yes.
  const body = m.forward_origin ? `[Sent on from another chat] ${text}` : text;
  await run(`insert into messages (chat_id, who, body, outside_id) values ($1, 'buyer', $2, $3) on conflict do nothing`, [chat, body.slice(0, 1500), String(m.message_id)]);
  return () => answer(chat);
}

/** Asks Telegram for new messages, for as long as the site runs. Needs no public address, so it works on a laptop. */
export async function keepAsking() {
  await telegram('deleteWebhook', {}).catch(() => {});
  let offset = 0;
  for (let misses = 0; ; ) {
    let at = 0;
    try {
      const updates = await telegram<Update[]>('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 40);
      for (const u of updates) {
        at = u.update_id;
        const later = await receive(u);
        offset = u.update_id + 1;
        misses = 0;
        later?.().catch((e) => console.error('Telegram:', e instanceof Error ? e.message : e));
      }
    } catch (e) {
      misses++;
      console.error('Telegram:', e instanceof Error ? e.message : e);
      // One message that keeps failing must not hold up everyone else's.
      if (at && misses > 5) [offset, misses] = [at + 1, 0];
      await new Promise((r) => setTimeout(r, Math.min(60, 2 ** misses) * 1000));
    }
  }
}
