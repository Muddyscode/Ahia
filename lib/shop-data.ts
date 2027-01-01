import 'server-only';
import type { AppKey } from '@/components/icons';
import { all, run, type Run } from './db';
import { TEST_MODE } from './env';
import { ahiaFee } from './money';
import { before, COUNTED, type OrderStatus } from './orders';
import type { Colour } from './shops';

export type ShopRow = {
  id: string; owner_id: string; slug: string; name: string; line: string; place: string; sells: string[];
  colour: Colour; voice: 'friendly' | 'direct' | 'polished'; chat_app: AppKey; chat_handle: string;
  bank_name: string; bank_number: string; bank_holder: string; hold_money: boolean; ahia_pays_courier: boolean;
  refund_wrong_item: 'refund' | 'exchange'; elsewhere: string; state: string; setup_step: number; pickup: boolean; ask_new_areas: boolean;
  opened_at: Date | null; paused_at: Date | null; stopped_at: Date | null; checked_at: Date | null; ahia_holds_money: boolean; created_at: Date;
};
export type Size = { size: string; left: number };
export type ItemRow = { id: string; name: string; about: string; price: number; lowest: number; photo: string | null; sizes: Size[]; old_price?: number | null; price_changed_at?: Date | null };
export type OrderRow = {
  id: string; number: number; buyer: string; phone: string; area: string; address: string; courier: string; gift: boolean;
  goods_total: number; delivery: number; ahia_fee: number; payment_charge: number; status: OrderStatus; refund_reason: string; note: string;
  chat_id: string | null; test: boolean; paid_at: Date | null; ready_asked_at: Date | null; ready_again_at: Date | null; ready_times: number; ready_at: Date | null; ready_note: string; held_at: Date | null; chance: boolean; delivery_full: number; refused: 'buyer' | 'shop' | null; rider_told_at: Date | null; rider_go_at: Date | null; app: AppKey | null; by_bachs: boolean; method: string | null; twice: boolean; twice_paid: number | null;
  lines: { name: string; size: string; quantity: number; price: number; item_id: string; photo: string | null }[];
};
/** A zone. `lowest` is the least the rider takes, and what a chance brings the price down to. Null when the charge is fixed. */
export type Area = { id: string; area: string; courier: string; rider_id?: string | null; charge: number; lowest: number | null; takes: string };
export type Pickup = { id: string; name: string; address: string };
/** `place` is set when the question is what delivery to somewhere new costs. */
export type Lesson = { id: string; question: string; answer: string | null; times_asked: number; place: string | null };

const PHOTO = `(select '/photo/' || p.item_id || '?v=' || floor(extract(epoch from p.changed_at)) from photos p where p.item_id = i.id)`;

/** Closes unpaid orders and puts their goods back on the shelf: the ones whose time is up, or all of one chat's. */
export const releaseUnpaid = (q: Run = run, chatId: string | null = null) =>
  q(
    `with closed as (
       update orders set status = 'cancelled' where status = 'waiting' and (hold_until < now() or chat_id = $1) returning id
     ), back as (
       select l.item_id, l.size, sum(l.quantity)::int as n from order_lines l join closed on closed.id = l.order_id group by 1, 2
     )
     update stock s set left_count = left_count + back.n from back where s.item_id = back.item_id and s.size = back.size`,
    [chatId],
  );

export async function itemsOf(shopId: string, itemId?: string) {
  await releaseUnpaid();
  return run<ItemRow>(
    `select i.id, i.name, i.about, i.price, i.lowest, i.old_price, i.price_changed_at, ${PHOTO} as photo,
       (select coalesce(json_agg(json_build_object('size', s.size, 'left', s.left_count) order by s.position, s.size), '[]') from stock s where s.item_id = i.id) as sizes
     from items i where i.shop_id = $1 and i.removed_at is null and ($2::uuid is null or i.id = $2) order by i.created_at`,
    [shopId, itemId ?? null],
  );
}
export const leftOf = (i: ItemRow) => i.sizes.reduce((t, s) => t + s.left, 0);

export const ordersOf = (shopId: string, orderId?: string) =>
  run<OrderRow>(
    `select o.*, nullif(c.app, 'try') as app,
       exists (select 1 from checkouts p where p.order_id = o.id and p.paid_at is not null) as by_bachs,
       (select p.method from checkouts p where p.order_id = o.id and p.paid_at is not null and not p.twice) as method,
       exists (select 1 from checkouts p where p.order_id = o.id and p.twice and p.refund_id is null) as twice,
       (select sum(p.amount)::int from checkouts p where p.order_id = o.id and p.twice and p.refund_id is null) as twice_paid,
       (select json_agg(json_build_object('name', l.name, 'size', l.size, 'quantity', l.quantity, 'price', l.price, 'item_id', l.item_id,
          'photo', (select ${PHOTO} from items i where i.id = l.item_id))) from order_lines l where l.order_id = o.id) as lines
     from orders o left join chats c on c.id = o.chat_id
     where o.shop_id = $1 and ($2::uuid is null or o.id = $2) and o.status <> 'cancelled' order by o.created_at desc limit 200`,
    [shopId, orderId ?? null],
  );
export const areasOf = (shopId: string) => run<Area>(
  // A shop with one rider needs to name them nowhere else.
  `select a.id, a.area, coalesce(r.name, a.courier) as courier, r.id as rider_id, a.charge, a.lowest, a.takes from delivery_areas a
   left join riders r on r.id = coalesce(a.rider_id, (select min(x.id::text)::uuid from riders x where x.shop_id = a.shop_id having count(*) = 1))
   where a.shop_id = $1 order by a.created_at`, [shopId]);
export const pickupsIn = (shopId: string) => run<Pickup>('select id, name, address from pickup_places where shop_id = $1 order by created_at', [shopId]);
export const lessonsOf = (shopId: string) =>
  run<Lesson>('select id, question, answer, times_asked, place from lessons where shop_id = $1 order by answer is not null, times_asked desc, created_at desc', [shopId]);

/** On the live site, a seller's practice orders are not sales. */
const REAL = TEST_MODE ? 'true' : 'not test';

/** Days start at midnight in Lagos. */
const TODAY = `date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'`;

export async function today(shopId: string) {
  const [sums] = await run<{ sold: number; orders: number; fee: number; charge: number; courier: number }>(
    `select coalesce(sum(goods_total + delivery), 0)::int as sold, count(*)::int as orders, coalesce(sum(ahia_fee), 0)::int as fee,
       coalesce(sum(payment_charge), 0)::int as charge, coalesce(sum(delivery), 0)::int as courier
     from orders where shop_id = $1 and ${REAL} and status = any($2) and paid_at >= ${TODAY}`,
    [shopId, COUNTED],
  );
  const hours = await run<{ hour: number; sold: number }>(
    `select extract(hour from paid_at at time zone 'Africa/Lagos')::int as hour, sum(goods_total + delivery)::int as sold
     from orders where shop_id = $1 and ${REAL} and status = any($2) and paid_at >= ${TODAY} group by 1`,
    [shopId, COUNTED],
  );
  return { ...sums, hours };
}

/** What is left for the owner after Ahia, the payment charge and the couriers Ahia pays. */
export const yoursOf = (shop: ShopRow, s: { sold: number; fee: number; charge: number; courier: number }) => s.sold - s.fee - s.charge - (shop.ahia_pays_courier ? s.courier : 0);

export async function lastWeek(shopId: string) {
  const days = await run<{ day: string; sold: number }>(
    `select to_char(d, 'Dy') as day, coalesce(sum(o.goods_total + o.delivery), 0)::int as sold
     from generate_series(${TODAY} - interval '6 days', ${TODAY}, interval '1 day') d
     left join orders o on o.shop_id = $1 and ${REAL} and o.status = any($2) and o.paid_at >= d and o.paid_at < d + interval '1 day'
     group by d order by d`,
    [shopId, COUNTED],
  );
  const best = await run<{ name: string; sold: number; money: number }>(
    `select l.name, sum(l.quantity)::int as sold, sum(l.quantity * l.price)::int as money
     from order_lines l join orders o on o.id = l.order_id
     where o.shop_id = $1 and ${REAL} and o.status = any($2) and o.paid_at >= ${TODAY} - interval '6 days'
     group by l.name order by money desc limit 5`,
    [shopId, COUNTED],
  );
  return { days, best };
}

export async function chatsOf(shopId: string) {
  return run<{ id: string; app: AppKey; buyer: string; taken_over: boolean; stuck: boolean; last: string }>(
    `select c.id, c.app, c.buyer, c.taken_over, c.stuck, coalesce((select body from messages m where m.chat_id = c.id order by id desc limit 1), '') as last
     from chats c where c.shop_id = $1 and c.app <> 'try' order by c.changed_at desc limit 100`, [shopId]);
}
export const messagesOf = (shopId: string, chatId: string) =>
  run<{ id: string; who: 'buyer' | 'agent' | 'owner' | 'event'; body: string; time: string; failed: boolean; order_id: string | null; photos: string[] }>(
    `select m.id::text, m.who, m.body, m.failed, m.order_id,
       array(select ${PHOTO} from items i where i.id = any(m.shown) and exists (select 1 from photos p where p.item_id = i.id)) as photos, to_char(m.at at time zone 'Africa/Lagos', 'HH24:MI') as time
     from messages m join chats c on c.id = m.chat_id where c.shop_id = $1 and c.id = $2 order by m.id`, [shopId, chatId]);

/** Moves an order on, only if it is in a status that allows it. Returns false when it was not. */
export async function moveOrder(shopId: string, orderId: string, to: OrderStatus, reason = '') {
  const moved = await run(
    `update orders set status = $3, refund_reason = case when $3 = 'refund_asked' then $5 else refund_reason end
     where id = $2 and shop_id = $1 and status = any($4) returning id`,
    [shopId, orderId, to, before(to), reason],
  );
  return moved.length > 0;
}

export const missedOf = (shopId: string) => run<{ what: string; times: number }>('select what, times from missed where shop_id = $1 order by times desc, what limit 8', [shopId]);
export const missedToday = async (shopId: string) => (await run<{ what: string }>(`select what from missed where shop_id = $1 and last_at >= ${TODAY} order by times desc, what limit 5`, [shopId])).map((m) => m.what);
export const soldToday = (shopId: string) =>
  run<{ name: string; sold: number }>(
    `select l.name, sum(l.quantity)::int as sold from order_lines l join orders o on o.id = l.order_id
     where o.shop_id = $1 and ${REAL} and o.status = any($2) and o.paid_at >= ${TODAY} group by l.name order by sold desc, l.name limit 6`, [shopId, COUNTED]);

export type Sale = {
  buyer: string; phone: string; address: string; app: AppKey; appUser: string; gift: boolean;
  itemId: string; size: string; quantity: number; price: number; area: Area | null; test: boolean;
};
/** Records a sale whose payment is confirmed. The stock is taken in the same step, so two buyers can never get the last one. */
export function recordPaidSale(shopId: string, sale: Sale, talk: ['buyer' | 'agent' | 'event', string][]) {
  return all(async (q: Run) => {
    // Locks the shop's row, so two sales at once cannot get the same order number.
    const [shop] = await q<{ closed: boolean }>('select paused_at is not null or stopped_at is not null as closed from shops where id = $1 for update', [shopId]);
    if (!shop || shop.closed) return null;
    const [item] = await q<{ name: string; lowest: number }>(
      `update stock s set left_count = left_count - $3 from items i
       where i.id = s.item_id and i.id = $1 and i.shop_id = $4 and i.removed_at is null and s.size = $2 and s.left_count >= $3
       returning i.name, i.lowest`,
      [sale.itemId, sale.size, sale.quantity, shopId],
    );
    if (!item) return null;
    if (sale.price < item.lowest) throw new Error('Below the lowest price');
    const [chat] = await q<{ id: string }>(
      `insert into chats (shop_id, app, app_user, buyer) values ($1, $2, $3, $4)
       on conflict (shop_id, app, app_user) do update set buyer = excluded.buyer, changed_at = now() returning id`,
      [shopId, sale.app, sale.appUser, sale.buyer],
    );
    for (const [who, body] of talk) await q('insert into messages (chat_id, who, body) values ($1, $2, $3)', [chat.id, who, body]);
    const goods = sale.price * sale.quantity;
    const delivery = sale.area?.charge ?? 0;
    const [order] = await q<{ id: string }>(
      `insert into orders (number, shop_id, chat_id, buyer, phone, area, address, courier, gift, goods_total, delivery, ahia_fee, status, test, paid_at)
       values ((select coalesce(max(number), 1000) + 1 from orders where shop_id = $1), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'paid', $12, now()) returning id`,
      [shopId, chat.id, sale.buyer, sale.phone, sale.area?.area ?? 'Pickup', sale.address, sale.area?.courier ?? '', sale.gift, goods, delivery, ahiaFee(goods), sale.test],
    );
    await q('insert into order_lines (order_id, item_id, size, name, quantity, price) values ($1, $2, $3, $4, $5, $6)',
      [order.id, sale.itemId, sale.size, item.name, sale.quantity, sale.price]);
    return order.id;
  });
}
