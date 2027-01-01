import 'server-only';
import { inPidgin } from './agent/rules';
import { awake } from './clock';
import { run, type Run } from './db';
import { sayToBuyer } from './send';

/** Chats where a buyer can hear us and answer. The others cannot be asked, so the seller decides alone. */
const CAN_ANSWER = `exists (select 1 from chats c where c.id = o.chat_id and c.app in ('tg', 'try'))`;
type Asked = { id: string; number: number; chat_id: string; address: string; area: string; gift: boolean; times: number };
const BACK = `returning o.id, o.number, o.chat_id, o.address, o.area, o.gift, o.ready_times as times`;
/** Not too early and not too late for a message nobody is waiting for. */
const FROM = 7;
const UNTIL = 21;

function question(o: Asked, pidgin: boolean, again: boolean) {
  // "for Ada, 5 Allen Avenue" is how addressOf writes an order that goes to somebody else. The buyer is asked, never Ada.
  const other = o.gift || o.address.startsWith('for ');
  const where = o.address.replace(/^for [^,]*, /, '') || o.area;
  if (pidgin) return again ? `Order ${o.number} still dey with us. ${other ? 'Person dey' : 'You dey'} ${where} to collect am now?` : `We don pack your order ${o.number}, and the rider fit come now. ${other ? 'Person dey' : 'You dey'} ${where} to collect am?`;
  return again ? `We still have your order ${o.number} here. ${other ? 'Is someone' : 'Are you'} at ${where} to receive it now?` : `Your order ${o.number} is packed and the rider can come now. ${other ? 'Is someone' : 'Are you'} at ${where} to receive it?`;
}
async function ask(orders: Asked[], again: boolean) {
  for (const o of orders) {
    const talk = await run<{ who: string; body: string }>(`select who, body from (select id, who, body from messages where chat_id = $1 and who = 'buyer' order by id desc limit 20) m order by id`, [o.chat_id]);
    await sayToBuyer(o.chat_id, question(o, inPidgin(talk), again || o.times > 1)).catch((e) => console.error('Could not ask:', e instanceof Error ? e.message : e));
  }
}

/** The goods are packed, so ask before the rider leaves. Returns how to ask once it is saved, or null when nobody can be asked. */
export async function askReady(orderId: string, q: Run = run) {
  const asked = await q<Asked>(
    `update orders o set ready_asked_at = now(), ready_again_at = null, ready_note = '', ready_times = ready_times + 1
     where o.id = $1 and o.status = 'packed' and o.area <> 'Pickup' and o.ready_at is null and ${CAN_ANSWER} ${BACK}`, [orderId]);
  return asked.length ? () => ask(asked, false) : null;
}

/** What the buyer said. A yes lets the rider go, and anything else keeps the order here. */
export const answerReady = (q: Run, chatId: string, number: number, now: boolean, when: string) => (now
  ? q(`update orders set ready_at = now(), ready_note = '' where chat_id = $1 and number = $2 and status = 'packed' and ready_asked_at is not null and ready_at is null`, [chatId, number])
  : q(`update orders set ready_note = $3, held_at = coalesce(held_at, now()) where chat_id = $1 and number = $2 and status = 'packed' and ready_asked_at is not null and ready_at is null`, [chatId, number, when.slice(0, 200) || 'Not now']));

/** How long a quiet buyer has before the question is asked once more, and then before the seller hears that the order waits. */
const HOUR = `interval '1 hour'`;
/** Runs on the timer: the second question after an hour, and a new one each morning for three days. */
export async function followReady(at = new Date()) {
  // Quiet for an hour after the second question too: from here on it is a trip that the rider did not make for nothing.
  await run(`update orders set held_at = now() where status = 'packed' and ready_at is null and held_at is null and ready_again_at < now() - ${HOUR}`);
  if (!awake(FROM, UNTIL, at)) return;
  await ask(await run<Asked>(
    `update orders o set ready_again_at = now() where o.status = 'packed' and o.ready_at is null and o.ready_note = '' and o.ready_again_at is null and o.ready_asked_at < now() - ${HOUR} and ${CAN_ANSWER} ${BACK}`), true);
  if (!awake(FROM + 1, UNTIL, at)) return;
  await ask(await run<Asked>(
    `update orders o set ready_asked_at = now(), ready_again_at = null, ready_note = '', ready_times = ready_times + 1
     where o.status = 'packed' and o.ready_at is null and o.held_at is not null and o.ready_times between 1 and 2
       and (o.ready_asked_at at time zone 'Africa/Lagos')::date < ($1::timestamptz at time zone 'Africa/Lagos')::date and ${CAN_ANSWER} ${BACK}`, [at]), true);
}

type State = { status: string; area?: string; ready_asked_at: Date | null; ready_at: Date | null; ready_note: string; held_at: Date | null };
/** Where a packed order stands with the buyer, in words for the seller. Null when nobody was asked. */
export const readyText = (o: State) =>
  o.status !== 'packed' || !o.ready_asked_at ? null : o.ready_at ? 'The buyer can receive it. The rider can go.' : o.ready_note ? `Not now. They said: “${o.ready_note}”` : o.held_at ? 'On hold. The buyer has not answered.' : 'Waiting for the buyer to say they can receive it.';
