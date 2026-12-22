import 'server-only';
import { notFound } from 'next/navigation';
import { currentOwner, isAdmin } from './auth';
import { run } from './db';
import { TEST_MODE } from './env';
import { COUNTED } from './orders';
import type { ShopRow } from './shop-data';

/** Every admin page and every admin change calls this first. Everyone else sees "not found". */
export async function requireAdmin() {
  const owner = await currentOwner();
  if (!isAdmin(owner)) notFound();
}

const REAL = TEST_MODE ? 'true' : 'not test';
const TODAY = `date_trunc('day', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'`;

export async function marketToday() {
  const [sums] = await run<{ sold: number; orders: number; fee: number; charge: number; selling: number }>(
    `select coalesce(sum(goods_total + delivery), 0)::float8 as sold, count(*)::int as orders, coalesce(sum(ahia_fee), 0)::float8 as fee,
       coalesce(sum(payment_charge), 0)::float8 as charge, count(distinct shop_id)::int as selling
     from orders where ${REAL} and status = any($1) and paid_at >= ${TODAY}`, [COUNTED]);
  const days = await run<{ day: string; sold: number }>(
    `select to_char(d, 'Dy') as day, coalesce(sum(o.goods_total + o.delivery), 0)::float8 as sold
     from generate_series(${TODAY} - interval '6 days', ${TODAY}, interval '1 day') d
     left join orders o on ${REAL} and o.status = any($1) and o.paid_at >= d and o.paid_at < d + interval '1 day' group by d order by d`, [COUNTED]);
  return { ...sums, days };
}

export type AdminShop = ShopRow & { phone: string; week: number; week_orders: number; refunds: number };
/** The week is the last 7 days. Refunds count both asked and given. */
export const allShops = (id?: string) =>
  run<AdminShop>(
    `select s.*, w.phone, o.week, o.week_orders, o.refunds from shops s join owners w on w.id = s.owner_id
     cross join lateral (
       select coalesce(sum(goods_total + delivery) filter (where status = any($1)), 0)::float8 as week,
         count(*) filter (where status = any($1))::int as week_orders, count(*) filter (where status in ('refund_asked', 'refunded'))::int as refunds
       from orders where shop_id = s.id and ${REAL} and paid_at > now() - interval '7 days') o
     where s.opened_at is not null and ($2::uuid is null or s.id = $2) order by o.week desc, s.opened_at desc limit 500`,
    [COUNTED, id ?? null]);
