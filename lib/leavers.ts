import 'server-only';
import { inPidgin } from './agent/rules';
import type { Reason } from './agent/moments';
import { awake } from './clock';
import { all, run, type Run } from './db';
import { CAN_SEND, sayToBuyer } from './send';

/** After 24 hours WhatsApp lets a shop send only messages that Meta has approved, so the question has to come before that. */
const QUIET = `between now() - interval '23 hours' and now() - interval '3 hours'`;

/** Asks buyers who were about to buy and went quiet what stopped them. Once, kindly, and never twice in 30 days. */
export async function askLeavers(at = new Date()) {
  if (!awake(8, 20, at)) return;
  const quiet = await run<{ id: string; shop_id: string; app: string; item: string | null }>(
    `select c.id, c.shop_id, c.app, coalesce(
         (select i.name from items i where i.shop_id = c.shop_id and left(i.id::text, 8) = c.draft->'items'->0->>'id' and i.removed_at is null), null) as item
     from chats c join shops s on s.id = c.shop_id and s.opened_at is not null and s.paused_at is null and s.stopped_at is null
     cross join lateral (select max(m.at) filter (where m.who = 'buyer') as wrote, (array_agg(m.who order by m.id desc))[1] as last from messages m where m.chat_id = c.id) m
     where c.app = 'tg' and not c.taken_over and not c.stuck and m.last = 'agent' and m.wrote ${QUIET}
       -- A draft is an order they were making. It is cleared when they pay and when the seller cancels.
       and jsonb_typeof(c.draft->'items') = 'array' and jsonb_array_length(c.draft->'items') > 0
       and not exists (select 1 from orders o where o.chat_id = c.id and (o.status = 'waiting' and o.hold_until > now() or o.paid_at > m.wrote))
       -- Here it is us who owe them a word.
       and not exists (select 1 from lesson_chats l join lessons q on q.id = l.lesson_id where l.chat_id = c.id and q.answer is null)
       and not exists (select 1 from leavers l where l.chat_id = c.id and l.asked_at > now() - interval '30 days')
     limit 20`);
  for (const c of quiet) {
    if (!CAN_SEND(c.app)) continue;
    // Two timers at once must not ask twice.
    const mine = await all(async (q) => {
      await q('select 1 from chats where id = $1 for update', [c.id]);
      if ((await q(`select 1 from leavers where chat_id = $1 and asked_at > now() - interval '30 days'`, [c.id])).length) return false;
      await q('insert into leavers (shop_id, chat_id) values ($1, $2)', [c.shop_id, c.id]);
      return true;
    });
    if (!mine) continue;
    const talk = await run<{ who: string; body: string }>(`select who, body from (select id, who, body from messages where chat_id = $1 and who = 'buyer' order by id desc limit 20) m order by id`, [c.id]);
    const what = c.item ?? (inPidgin(talk) ? 'something' : 'something from us');
    await sayToBuyer(c.id, inPidgin(talk) ? `You been wan buy ${what}. Wetin stop you: the price, the delivery, or you never trust us reach?` : `You were about to buy ${what}. What stopped you: the price, the delivery, or are you not sure about us yet?`);
  }
}

/** Whether our question still waits for an answer. */
export const isLeaver = async (chatId: string) => (await run(`select 1 from leavers where chat_id = $1 and reason is null and asked_at > now() - interval '3 days'`, [chatId])).length > 0;
export const keepReason = (q: Run, chatId: string, reason: Reason, said: string) =>
  q(`update leavers set reason = $2, said = $3, answered_at = now() where chat_id = $1 and reason is null and asked_at > now() - interval '3 days'`, [chatId, reason, said.slice(0, 300)]);
