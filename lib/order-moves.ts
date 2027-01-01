import 'server-only';
import { inPidgin } from './agent/rules';
import { run, type Run } from './db';
import { naira } from './money';
import { before, type OrderStatus } from './orders';
import { askReady } from './ready';
import { sayToBuyer } from './send';

type Moved = { chat_id: string | null; number: number; area: string; total: number; test: boolean; place: string; kept: number };
const BACK = `returning o.chat_id, o.number, o.area, o.goods_total + case when o.refused = 'buyer' then 0 else o.delivery end as total, case when o.refused = 'buyer' then o.delivery else 0 end as kept, o.test, coalesce(case when o.area = 'Pickup' then nullif(o.address, '') end, (select place from shops where id = o.shop_id)) as place`;

type News = 'packed' | 'on_the_way' | 'delivered' | 'refunded' | 'kept' | 'cancelled';
/** What a buyer hears when their order moves, in English and in Pidgin. Only the moves they are waiting for. */
function news(to: News, o: Moved, why: string): [string, string] | null {
  const pickup = o.area === 'Pickup';
  const n = o.number;
  const reason = why && ` ${why.replace(/[^.!?]$/, '$&.')}`;
  if (to === 'packed' && pickup) return [`Your order ${n} is packed and ready to pick up${o.place ? ` at ${o.place}` : ''}.`, `Your order ${n} don ready. Come carry am${o.place ? ` for ${o.place}` : ''}.`];
  if (to === 'on_the_way' && !pickup) return [`Your order ${n} is on its way to you.`, `Your order ${n} dey come.`];
  if (to === 'refunded') return [`We have sent back ${naira(o.total)} for your order ${n}.${o.kept > 0 ? ` The ${naira(o.kept)} for delivery went to the rider, who made the trip.` : ''}`, `We don send your ${naira(o.total)} back for order ${n}.${o.kept > 0 ? ` The ${naira(o.kept)} na for the rider wey carry am come.` : ''}`];
  if (to === 'kept') return [`We looked at your order ${n}, and we cannot send the money back for this one.${reason}`, `We don check your order ${n}. We no fit send the money back for this one.${reason}`];
  if (to === 'cancelled') return [`Sorry, we had to cancel your order ${n}.${reason} Please do not pay for it. Would you like something else?`, `Sorry o, we don cancel your order ${n}.${reason} Abeg no pay for am. You wan see another thing?`];
  return null;
}
/** Tells the buyer. Run it once the move is saved. */
export type Tell = () => Promise<void>;
const tell = (to: News, o: Moved | undefined, why = ''): Tell | null =>
  o ? async () => {
    const body = news(to, o, why.trim());
    if (!body || !o.chat_id) return;
    const talk = await run<{ who: string; body: string }>(`select who, body from (select id, who, body from messages where chat_id = $1 and who = 'buyer' order by id desc limit 20) m order by id`, [o.chat_id]);
    await sayToBuyer(o.chat_id, body[inPidgin(talk) ? 1 : 0]);
  } : null;

const PATH: OrderStatus[] = ['paid', 'packed', 'on_the_way', 'delivered'];
/** Moves an order on. Returns how to tell the buyer, or null when it could not move. An owner who writes "1003 is delivered" may skip the steps in between. */
export async function sendOn(shopId: string, orderId: string, to: 'packed' | 'on_the_way' | 'delivered', skip = false, q: Run = run) {
  const from = skip ? PATH.slice(0, PATH.indexOf(to)) : before(to).filter((s) => s !== 'refund_asked');
  const [o] = await q<Moved>(`update orders o set status = $3 where id = $2 and shop_id = $1 and status = any($4) ${BACK}`, [shopId, orderId, to, from]);
  // Before a rider goes anywhere, the buyer says whether they can receive it.
  const ask = o && to === 'packed' ? await askReady(orderId, q) : null;
  return ask ?? tell(to, o);
}

/** Sending real money back goes through Bachs, which is not connected yet, so this is for test orders only. */
export async function refundOrder(shopId: string, orderId: string, reason = '', q: Run = run) {
  const [o] = await q<Moved>(
    `update orders o set status = 'refunded', refund_reason = case when refund_reason = '' then $4 else refund_reason end
     where id = $2 and shop_id = $1 and test and status = any($3) ${BACK}`, [shopId, orderId, [...PATH, 'refund_asked'], reason]);
  return tell('refunded', o);
}

/**
 * The rider came back with it. The seller says whose doing it was: a buyer who changed their mind leaves the delivery money with
 * the rider, and a seller who sent the wrong thing gives everything back. The money itself waits for the seller, as every refund does.
 */
export async function refuseOrder(shopId: string, orderId: string, whose: 'buyer' | 'shop', back: boolean, q: Run = run) {
  const moved = await q(
    `update orders set status = 'refund_asked', refused = $3, refused_at = now(), refund_reason = $4 where id = $2 and shop_id = $1 and status = 'on_the_way' returning id`,
    [shopId, orderId, whose, whose === 'buyer' ? 'They did not want it at the door.' : 'The wrong thing was sent.']);
  if (moved.length && back) await q('update stock s set left_count = left_count + l.quantity from order_lines l where l.order_id = $1 and s.item_id = l.item_id and s.size = l.size', [orderId]);
  return moved.length > 0;
}

/** The owner looked at a refund request and said no. */
export async function keepOrder(shopId: string, orderId: string, why = '', q: Run = run) {
  const [o] = await q<Moved>(`update orders o set status = 'delivered' where id = $2 and shop_id = $1 and status = 'refund_asked' ${BACK}`, [shopId, orderId]);
  return tell('kept', o, why);
}

/** Closes an unpaid order. `back` says whether its goods are really there to go back on the shelf. */
export async function cancelOrder(shopId: string, orderId: string, back: boolean, why = '', q: Run = run) {
  const [o] = await q<Moved>(`update orders o set status = 'cancelled' where id = $2 and shop_id = $1 and status = 'waiting' ${BACK}`, [shopId, orderId]);
  if (o && back) await q('update stock s set left_count = left_count + l.quantity from order_lines l where l.order_id = $1 and s.item_id = l.item_id and s.size = l.size', [orderId]);
  if (o?.chat_id) await q('update chats set draft = null where id = $1', [o.chat_id]);
  return tell('cancelled', o, why);
}
