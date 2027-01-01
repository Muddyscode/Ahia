import 'server-only';
import { run } from './db';
import { TEST_MODE } from './env';
import { naira } from './money';

const REAL = TEST_MODE ? 'true' : 'not o.test';
type Part = { n: number; money: number };
export type Saved = { trips: Part; fakes: Part; back: Part };
/** Midnight in Lagos, so many days ago. */
const since = `(date_trunc('day', now() at time zone 'Africa/Lagos') - make_interval(days => $2)) at time zone 'Africa/Lagos'`;

/**
 * What Ahia saved a shop, worked out from the orders every time. Nothing is estimated.
 * - trips: what the rider charges, for an order kept back because the buyer was quiet or could not receive it. Once per order. Not
 *   counted when the seller sent it anyway.
 * - fakes: the goods in an order that the buyer said was paid, while no money came and they paid for nothing later. One per chat.
 * - back: orders paid within 7 days of asking why the buyer left. These are sales, so they never go into one sum with the others.
 */
export async function savedOf(shopId: string, days = 0): Promise<Saved> {
  const [r] = await run<{ tn: number; tm: number; fn: number; fm: number; bn: number; bm: number }>(
    `with trips as (
       select o.delivery as money from orders o where o.shop_id = $1 and ${REAL} and o.held_at >= ${since} and not (o.status in ('on_the_way', 'delivered') and o.ready_at is null)
     ), fakes as (
       select distinct on (o.chat_id) o.goods_total as money from orders o where o.shop_id = $1 and ${REAL} and o.status = 'cancelled' and o.claimed_at >= ${since}
         and not exists (select 1 from orders p where p.chat_id = o.chat_id and (p.paid_at > o.created_at or p.status = 'waiting')) order by o.chat_id, o.claimed_at desc
     ), back as (
       select o.goods_total as money from orders o where o.shop_id = $1 and ${REAL} and o.paid_at >= ${since} and o.status <> 'refunded'
         and exists (select 1 from leavers l where l.chat_id = o.chat_id and o.paid_at between l.asked_at and l.asked_at + interval '7 days')
     )
     select (select count(*)::int from trips) as tn, (select coalesce(sum(money), 0)::int from trips) as tm,
       (select count(*)::int from fakes) as fn, (select coalesce(sum(money), 0)::int from fakes) as fm,
       (select count(*)::int from back) as bn, (select coalesce(sum(money), 0)::int from back) as bm`, [shopId, days]);
  return { trips: { n: r.tn, money: r.tm }, fakes: { n: r.fn, money: r.fm }, back: { n: r.bn, money: r.bm } };
}

/** For the owner's report. A day with nothing saved has no line at all. */
export function savedLines(s: Saved): string[] {
  const lines: string[] = [];
  if (s.trips.n) lines.push(`${naira(s.trips.money)} in rider trips not wasted: ${s.trips.n === 1 ? '1 order' : `${s.trips.n} orders`} stayed with you while the buyer was not ready.`);
  if (s.fakes.n) lines.push(`${naira(s.fakes.money)} in goods stayed with you: ${s.fakes.n === 1 ? '1 buyer' : `${s.fakes.n} buyers`} said they had paid, and no money came.`);
  if (s.back.n) lines.push(`${naira(s.back.money)} in sales came back after I asked why ${s.back.n === 1 ? 'the buyer' : 'the buyers'} left.`);
  return lines;
}

/** How far buyers got, and why they stopped, in the last 30 days. People who never bought are in here too. */
export async function stopsOf(shopId: string) {
  const [[far], why] = await Promise.all([
    run<{ wrote: number; chose: number; sent: number; paid: number }>(
      `select count(*)::int as wrote, count(*) filter (where chose or sent)::int as chose, count(*) filter (where sent)::int as sent, count(*) filter (where paid)::int as paid from (
         select coalesce(jsonb_typeof(c.draft->'items') = 'array' and jsonb_array_length(c.draft->'items') > 0, false) as chose,
           exists (select 1 from orders o where o.chat_id = c.id and ${REAL}) as sent, exists (select 1 from orders o where o.chat_id = c.id and ${REAL} and o.paid_at is not null) as paid
         from chats c where c.shop_id = $1 and c.app <> 'try' and exists (select 1 from messages m where m.chat_id = c.id and m.who = 'buyer' and m.at > now() - interval '30 days')) x`, [shopId]),
    run<{ reason: string | null; n: number }>(`select reason, count(*)::int as n from leavers where shop_id = $1 and asked_at > now() - interval '30 days' group by reason order by n desc`, [shopId]),
  ]);
  return { ...far, why };
}
export const WHY_NAMES: Record<string, string> = { price: 'The price', delivery: 'The delivery', trust: 'Not sure about the shop', other: 'Something else', none: 'Did not answer' };
