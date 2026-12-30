import 'server-only';
import { run } from './db';
import { TEST_MODE } from './env';
import { naira } from './money';
import { otherWays, payText, SAVE_CARD, yesText } from './pay-text';
import type { Payment } from './send';

const BASE = process.env.TELEGRAM_API ?? 'https://api.telegram.org';
type Result<T> = { ok: boolean; result: T; description?: string; parameters?: { retry_after?: number } };

/** Calls the bot. The token is part of the address, so errors never repeat the address. */
export async function telegram<T = unknown>(method: string, body: Record<string, unknown> | FormData, seconds = 20): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let wait = 1;
    let problem: string;
    try {
      const form = body instanceof FormData;
      const res = await fetch(`${BASE}/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
        method: 'POST', body: form ? body : JSON.stringify(body), headers: form ? undefined : { 'content-type': 'application/json' }, signal: AbortSignal.timeout(seconds * 1000),
      });
      const answer = (await res.json()) as Result<T>;
      if (answer.ok) return answer.result;
      problem = `${res.status} ${answer.description ?? ''}`;
      if (res.status === 429) wait = Math.min(answer.parameters?.retry_after ?? 2, 20);
      else if (res.status < 500) throw new TelegramRefused(`Telegram ${method}: ${problem}`);
    } catch (e) {
      if (e instanceof TelegramRefused) throw e;
      problem = e instanceof Error ? e.name : 'no connection';
    }
    if (attempt >= 2) throw new Error(`Telegram ${method}: ${problem}`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
}
class TelegramRefused extends Error {}

const shared = globalThis as { ahiaBot?: Promise<string | null> };
/** The bot's username, or null when there is no bot. */
export function botName(): Promise<string | null> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return Promise.resolve(null);
  return (shared.ahiaBot ??= telegram<{ username: string }>('getMe', {}).then((me) => me.username, () => { shared.ahiaBot = undefined; return null; }));
}

export async function sendTelegram(m: { body: string; order_id: string | null; shown: string[]; app_user: string; shop_id: string; shop: string }, payment: Payment | null): Promise<number | undefined> {
  for (const id of m.shown) {
    const [p] = await run<{ bytes: Uint8Array<ArrayBuffer>; name: string }>('select p.bytes, i.name from photos p join items i on i.id = p.item_id where i.id = $1', [id]);
    if (!p) continue;
    const form = new FormData();
    form.set('chat_id', m.app_user);
    form.set('caption', p.name);
    form.set('photo', new Blob([p.bytes], { type: 'image/jpeg' }), 'photo.jpg');
    await telegram('sendPhoto', form);
  }
  // One bot serves every shop. If the buyer is with another shop now, say who is writing.
  const [person] = await run<{ shop_id: string }>('select shop_id from telegram_people where person = $1', [m.app_user]);
  const text = person && person.shop_id !== m.shop_id ? `${m.shop}: ${m.body}`.trim() : m.body;
  const send = async (body: object) => (await telegram<{ message_id?: number }>('sendMessage', { chat_id: m.app_user, ...body })).message_id;
  if (!payment) return send({ text });
  const { order, ways, id, card } = payment;
  if (card) {
    return send({ text: [text, yesText(order, card)].filter(Boolean).join('\n\n'), reply_markup: { inline_keyboard: [
      [{ text: `Yes, pay ${naira(order.total)}`, callback_data: `card:${id}` }], [{ text: 'Pay another way', callback_data: `ways:${id}` }],
    ] } });
  }
  if (!ways && !(TEST_MODE && order.test)) throw new Error('There is no way to pay for this order');
  const buttons = [
    ...(ways?.bank ? [{ text: 'Copy the account number', copy_text: { text: ways.bank.account_number } }] : []),
    // Opens on top of the chat, so closing it brings the buyer back to where they were.
    ...(ways?.url ? [{ text: otherWays(ways.bank, order.total), web_app: { url: ways.url } }] : []),
    // Telegram opens this kind of button only in this chat, so it does not work in a copy sent on to somebody else, whose card would end up here.
    ...(ways?.save ? [{ text: SAVE_CARD, web_app: { url: ways.save } }] : []),
    ...(ways ? [] : [{ text: otherWays(null, order.total), callback_data: `pay:${id}` }]),
  ];
  return send({ text: [text, payText(order, ways?.bank ?? null, Boolean(ways?.save))].filter(Boolean).join('\n\n'), reply_markup: { inline_keyboard: buttons.map((b) => [b]) } });
}
