import 'server-only';
import { all, type Run } from './db';
import { ahiaFee, naira } from './money';
import type { OrderStatus } from './orders';

export const HOLD_MINUTES = 30;
/** Someone else took the last one a moment ago. */
export class SoldOut extends Error {}

type Line = { itemId: string; size: string; quantity: number; price: number };
export type NewOrder = {
  shopId: string; chatId: string; buyer: string; phone: string; area: string; address: string; courier: string; delivery: number;
  gift: boolean; note: string; lines: Line[]; test: boolean;
  /** What delivery costs without a chance, whether one is used, and which paid plan it comes from. */
  deliveryFull?: number; chance?: boolean; planId?: string | null; riderId?: string | null;
  /** Set when the buyer still has to choose on the checkout page, or has just chosen there. */
  checkoutKey?: string; decided?: boolean;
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
    `insert into orders (number, shop_id, chat_id, buyer, phone, area, address, courier, gift, note, goods_total, delivery, ahia_fee, status, test, hold_until, delivery_full, chance, plan_id, rider_id, checkout_key, decided_at)
     values ((select coalesce(max(number), 1000) + 1 from orders where shop_id = $1), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'waiting', $13, now() + make_interval(mins => $14), $15, $16, $17, $18, $19, case when $20 then now() end) returning id`,
    [o.shopId, o.chatId, o.buyer, o.phone, o.area, o.address, o.courier, o.gift, o.note, goods, o.delivery, ahiaFee(goods), o.test, HOLD_MINUTES, o.deliveryFull ?? o.delivery, o.chance ?? false, o.planId ?? null, o.riderId ?? null, o.checkoutKey ?? null, o.decided ?? false]);
  for (const l of o.lines) {
    const item = await take(q, o.shopId, l);
    if (l.price < item.lowest) throw new Error('Below the lowest price');
    await q('insert into order_lines (order_id, item_id, size, name, quantity, price) values ($1, $2, $3, $4, $5, $6)', [order.id, l.itemId, l.size, item.name, l.quantity, l.price]);
  }
  return order.id;
}

/** What Bachs told us about the money: which of our notes it belongs to, how it was paid, what Bachs kept from the price, and what the buyer paid in all. */
export type Money = { checkoutId: string; paymentId: string | null; method: string | null; charge: number | null; paid: number };

/**
 * The money is in. Only an answer from Bachs, or the button that stands in for it, may call this. Safe to call twice.
 * Returns the chat that must hear about it, and whether the order had been paid already.
 */
export function settle(orderId: string, money?: Money): Promise<{ chat: string | null; twice: boolean } | null> {
  const once = () => all(async (q) => {
    type Paid = { id: string; shop_id: string; chat_id: string | null; number: number; status: OrderStatus; total: number };
    const get = async (id: string) => (await q<Paid>('select id, shop_id, chat_id, number, status, goods_total + delivery as total from orders where id = $1 for update', [id]))[0];
    let o = await get(orderId);
    if (!o) return null;
    // Kept in the same breath as the order, so that the same money never counts twice.
    if (money && !(await q('update checkouts set paid_at = now(), payment_id = $2, method = $3, amount = $4 where outside_id = $1 and paid_at is null returning 1', [money.checkoutId, money.paymentId, money.method, money.paid])).length) return null;
    if (o.status === 'cancelled' && o.chat_id) {
      // They changed the size and then paid the account they got first. The money is for what they want now.
      const [now] = await q<{ id: string }>(`select id from orders where chat_id = $1 and status = 'waiting' and goods_total + delivery = $2 order by created_at desc limit 1`, [o.chat_id, o.total]);
      if (now) o = await get(now.id);
    }
    if (o.status !== 'waiting' && o.status !== 'cancelled') {
      if (!money) return null;
      await q('update checkouts set twice = true where outside_id = $1', [money.checkoutId]);
      return { chat: o.chat_id, twice: true };
    }

    let short = false;
    if (o.status === 'cancelled') {
      // Paid after the half hour. Take the goods again if every one of them is still there.
      const lines = await q<{ item_id: string; size: string; quantity: number; enough: boolean }>(
        `select l.item_id, l.size, l.quantity, coalesce(s.left_count >= l.quantity, false) as enough
         from order_lines l left join items i on i.id = l.item_id and i.removed_at is null
         left join stock s on s.item_id = i.id and s.size = l.size where l.order_id = $1`, [o.id]);
      short = lines.some((l) => !l.enough);
      if (!short) for (const l of lines) await take(q, o.shop_id, { itemId: l.item_id, size: l.size, quantity: l.quantity });
    }
    await q(`update orders set status = $2, refund_reason = $3, paid_at = now(), hold_until = null, payment_charge = coalesce($4, payment_charge) where id = $1`,
      [o.id, short ? 'refund_asked' : 'paid', short ? 'It sold out before the money came in.' : '', money?.charge ?? null]);
    if (!o.chat_id) return { chat: null, twice: false };
    await q(`insert into messages (chat_id, who, body, order_id) values ($1, 'event', $2, $3)`,
      [o.chat_id, `Bachs confirmed ${naira(o.total)} for order ${o.number}.${short ? ' But the goods sold out before it came in, so the shop will send the money back.' : ''}`, o.id]);
    await q(`update chats set haggle = '{}', draft = null, changed_at = now() where id = $1`, [o.chat_id]);
    return { chat: o.chat_id, twice: false };
  });
  // If the last one goes while a late payment is being checked, checking again finds it gone.
  return once().catch((e) => { if (e instanceof SoldOut) return once(); throw e; });
}
export const confirmPayment = async (orderId: string) => (await settle(orderId))?.chat ?? null;

export type NewSize = { itemId: string; from: string; to: string };
/** Another size for a paid order that nobody has packed yet. The price stays, because it is the same item. */
export async function changeSize(q: Run, chatId: string, orderNumber: number, c: NewSize) {
  const [o] = await q<{ id: string; shop_id: string }>(`select id, shop_id from orders where chat_id = $1 and number = $2 and status = 'paid' for update`, [chatId, orderNumber]);
  const [line] = o ? await q<{ quantity: number }>('select quantity from order_lines where order_id = $1 and item_id = $2 and size = $3', [o.id, c.itemId, c.from]) : [];
  if (!line) throw new SoldOut();
  await take(q, o.shop_id, { itemId: c.itemId, size: c.to, quantity: line.quantity });
  await q('update stock set left_count = left_count + $3 where item_id = $1 and size = $2', [c.itemId, c.from, line.quantity]);
  await q('update order_lines set size = $4 where order_id = $1 and item_id = $2 and size = $3', [o.id, c.itemId, c.from, c.to]);
  await q(`update orders set note = left(concat_ws('. ', nullif(note, ''), $2::text), 400) where id = $1`, [o.id, `The buyer changed size ${c.from} to ${c.to}`]);
}
