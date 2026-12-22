import 'server-only';
import { all, type Run } from './db';
import { ahiaFee, naira, paymentCharge } from './money';
import type { OrderStatus } from './orders';

export const HOLD_MINUTES = 30;
/** Someone else took the last one a moment ago. */
export class SoldOut extends Error {}

type Line = { itemId: string; size: string; quantity: number; price: number };
export type NewOrder = {
  shopId: string; chatId: string; buyer: string; phone: string; area: string; address: string; courier: string; delivery: number;
  gift: boolean; note: string; lines: Line[]; test: boolean;
};

async function take(q: Run, shopId: string, l: Omit<Line, 'price'>) {
  const [item] = await q<{ name: string; lowest: number }>(
    `update stock s set left_count = left_count - $3 from items i
     where i.id = s.item_id and i.id = $1 and i.shop_id = $4 and i.removed_at is null and s.size = $2 and s.left_count >= $3 returning i.name, i.lowest`,
    [l.itemId, l.size, l.quantity, shopId]);
  if (!item) throw new SoldOut();
  return item;
}

/** Makes an unpaid order and keeps its goods aside for half an hour. Must run inside all(). */
export async function openOrder(q: Run, o: NewOrder) {
  // Locks the shop's row, so two orders at once cannot get the same number.
  const [shop] = await q<{ closed: boolean }>('select paused_at is not null or stopped_at is not null as closed from shops where id = $1 for update', [o.shopId]);
  if (!shop || shop.closed) throw new SoldOut();
  const goods = o.lines.reduce((t, l) => t + l.price * l.quantity, 0);
  const [order] = await q<{ id: string }>(
    `insert into orders (number, shop_id, chat_id, buyer, phone, area, address, courier, gift, note, goods_total, delivery, ahia_fee, payment_charge, status, test, hold_until)
     values ((select coalesce(max(number), 1000) + 1 from orders where shop_id = $1), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'waiting', $14, now() + make_interval(mins => $15)) returning id`,
    [o.shopId, o.chatId, o.buyer, o.phone, o.area, o.address, o.courier, o.gift, o.note, goods, o.delivery, ahiaFee(goods), paymentCharge(goods + o.delivery), o.test, HOLD_MINUTES]);
  for (const l of o.lines) {
    const item = await take(q, o.shopId, l);
    if (l.price < item.lowest) throw new Error('Below the lowest price');
    await q('insert into order_lines (order_id, item_id, size, name, quantity, price) values ($1, $2, $3, $4, $5, $6)', [order.id, l.itemId, l.size, item.name, l.quantity, l.price]);
  }
  return order.id;
}

/**
 * The money is in. Only Bachs' signed notice, or the pretend button on a test order, may call this. Safe to call twice.
 * Returns the chat that must hear about it.
 */
export function confirmPayment(orderId: string): Promise<string | null> {
  const confirm = () => all(async (q) => {
    const [o] = await q<{ shop_id: string; chat_id: string | null; number: number; status: OrderStatus; total: number; test: boolean }>(
      'select shop_id, chat_id, number, status, goods_total + delivery as total, test from orders where id = $1 for update', [orderId]);
    if (!o || (o.status !== 'waiting' && o.status !== 'cancelled')) return null;

    let short = false;
    if (o.status === 'cancelled') {
      // Paid after the half hour. Take the goods again if every one of them is still there.
      const lines = await q<{ item_id: string; size: string; quantity: number; enough: boolean }>(
        `select l.item_id, l.size, l.quantity, coalesce(s.left_count >= l.quantity, false) as enough
         from order_lines l left join items i on i.id = l.item_id and i.removed_at is null
         left join stock s on s.item_id = i.id and s.size = l.size where l.order_id = $1`, [orderId]);
      short = lines.some((l) => !l.enough);
      if (!short) for (const l of lines) await take(q, o.shop_id, { itemId: l.item_id, size: l.size, quantity: l.quantity });
    }
    await q(`update orders set status = $2, refund_reason = $3, paid_at = now(), hold_until = null where id = $1`,
      [orderId, short ? 'refund_asked' : 'paid', short ? 'It sold out before the money came in.' : '']);
    if (!o.chat_id) return null;
    await q(`insert into messages (chat_id, who, body, order_id) values ($1, 'event', $2, $3)`,
      [o.chat_id, `Bachs confirmed ${naira(o.total)} for order ${o.number}${o.test ? ' (test payment)' : ''}.${short ? ' But the goods sold out before it came in, so the shop will send the money back.' : ''}`, orderId]);
    await q(`update chats set haggle = '{}', draft = null, changed_at = now() where id = $1`, [o.chat_id]);
    return o.chat_id;
  });
  // If the last one goes while a late payment is being checked, checking again finds it gone.
  return confirm().catch((e) => { if (e instanceof SoldOut) return confirm(); throw e; });
}
