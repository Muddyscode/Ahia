import 'server-only';
import { randomBytes } from 'node:crypto';
import type { Draft } from './agent/rules';
import { findArea, pickupsOf } from './agent/rules';
import { BACHS_ON, planPage, savedWays, waysToPay } from './bachs';
import { chancesFor, offerPlan, settlePlan } from './chances';
import { all, run, type Run } from './db';
import { CHANCES, chancesLeft, DELIVERY_STARTS_ON, lowOf, PLAN, planAdds, withChance, worthIt } from './delivery';
import { TEST_MODE } from './env';
import type { OrderStatus } from './orders';
import type { Ways } from './pay-text';
import { confirmPayment, openOrder, SoldOut } from './payments';
import { areasOf, pickupsIn, releaseUnpaid, type ShopRow } from './shop-data';
import { placesOf } from './zones';

/** What the buyer decides on the page. Prices are never in here: the page only says which one, and the records say how much. */
export type Choice = { deliver: boolean; zone?: string; place?: string; address?: string; receiver?: string; pickup?: string; phone: string; useChance?: boolean };
export type Zone = { id: string; places: string[]; price: number; low: number | null; takes: string; /** The low price that more chances would bring, where they help. */ more: number | null };
/** Only what the buyer may see. */
export type Checkout = {
  key: string; stage: 'choose' | 'pay' | 'paid' | 'over'; shop: string; number: number; until: string; goods: number;
  lines: { name: string; size: string; quantity: number; price: number; photo: string | null }[];
  zones: Zone[]; pickups: string[]; chances: { left: number; of: number }; plan: { price: number; adds: number }; start: Choice; total: number; ways: Ways | null;
};
type Row = {
  id: string; number: number; status: OrderStatus; open: boolean; until: string; goods_total: number; delivery: number; area: string; address: string; phone: string; chance: boolean; decided_at: Date | null; test: boolean;
  shop_id: string; chat_id: string; buyer: string; gift: boolean; note: string; rider_id: string | null; app: string; app_user: string; draft: Draft | null;
};
const KEY = /^[\w-]{24}$/;
const find = async (key: string, q: Run = run, lock = '') => (KEY.test(key) ? await q<Row>(
  `select o.*, c.app, c.app_user, c.draft, o.status = 'waiting' and o.hold_until > now() as open, trim(to_char(o.hold_until at time zone 'Africa/Lagos', 'FMHH12:MI AM')) as until
   from orders o join chats c on c.id = o.chat_id where o.checkout_key = $1 ${lock}`, [key]) : [])[0];
const isTest = (o: { test: boolean }) => TEST_MODE && o.test && !BACHS_ON;

async function around(o: Row) {
  const [[shop], areas, places, { chances, planId }] = await Promise.all([
    run<ShopRow>('select * from shops where id = $1', [o.shop_id]), areasOf(o.shop_id), pickupsIn(o.shop_id), chancesFor(o.chat_id, o.shop_id, o)]);
  return { shop, areas, chances, planId, pickups: pickupsOf({ shop, pickups: places }) };
}

export async function checkoutOf(asked: string): Promise<Checkout | null> {
  let [key, o] = [asked, await find(asked)];
  if (!o) return null;
  // The button in the chat still opens the first page after a buyer chose again. It leads to the order that took its place.
  if (o.status === 'cancelled') {
    const [now] = await run<{ key: string }>(`select checkout_key as key from orders where chat_id = $1 and status = 'waiting' and hold_until > now() and checkout_key is not null and decided_at is not null order by created_at desc limit 1`, [o.chat_id]);
    if (now) [key, o] = [now.key, (await find(now.key))!];
  }
  const { shop, areas, chances, pickups } = await around(o);
  const lines = await run<Checkout['lines'][number]>(
    `select l.name, l.size, l.quantity, l.price, (select '/photo/' || p.item_id || '?v=' || floor(extract(epoch from p.changed_at)) from photos p where p.item_id = l.item_id) as photo from order_lines l where l.order_id = $1`, [o.id]);
  // With no way to pay yet, the page has to offer the button again.
  const made = o.open && o.decided_at ? await savedWays(o) : null;
  const ways = made && (made.bank || made.url) ? made : null;
  const stage = o.status === 'waiting' ? (!o.open ? 'over' : ways ? 'pay' : 'choose') : o.status === 'cancelled' ? 'over' : 'paid';
  // An old link must not show somebody's address for ever. Once it is paid, the page needs none of it.
  const said = stage === 'choose' || stage === 'pay';
  const v = { areas, shop, pickups: undefined };
  const zone = o.decided_at ? areas.find((a) => a.area === o.area) : findArea(v, o.draft?.area);
  const spot = o.decided_at ? (o.area === 'Pickup' ? pickups.find((p) => p.where === o.address)?.area : undefined) : pickups.find((p) => p.area === o.draft?.area)?.area;
  const mine = /^for ([^,]*), (.*)$/s.exec(o.address);
  const start: Choice = !said ? { deliver: o.area !== 'Pickup', phone: '' } : {
    // What they told us in the chat counts as their choice. Otherwise the switch starts where Michael puts it.
    deliver: !pickups.length || Boolean(zone) || (!spot && DELIVERY_STARTS_ON && areas.length > 0), zone: zone?.id,
    place: zone && (placesOf(zone.area).length === 1 ? placesOf(zone.area)[0] : placesOf(zone.area).find((p) => `${o.address} ${o.draft?.address ?? ''}`.toLowerCase().includes(p.toLowerCase()))),
    address: o.decided_at ? (o.area === 'Pickup' ? '' : mine?.[2] ?? o.address) : o.draft?.address?.replace(/^pick\s?-?up$/i, '') ?? '', receiver: o.decided_at ? mine?.[1] : o.draft?.receiver || undefined,
    pickup: spot ?? (pickups.length === 1 ? pickups[0].area : undefined), phone: o.phone || (o.draft?.phone ?? ''), useChance: o.decided_at ? o.chance : o.draft?.use_chance ?? true,
  };
  return {
    key, stage, shop: shop.name, number: o.number, until: o.until, goods: o.goods_total, lines, start, total: o.goods_total + o.delivery,
    zones: areas.map((a) => ({ id: a.id, places: placesOf(a.area), price: a.charge, low: withChance(a, chances), takes: a.takes, more: (chances.plan === 'can' || chances.plan === 'offered') && worthIt(a, chances) ? lowOf(a) : null })),
    pickups: pickups.map((p) => p.area), chances: { left: chancesLeft(chances), of: chances.plan === 'paid' ? PLAN.total : CHANCES }, plan: { price: PLAN.price, adds: planAdds(chances) },
    ways,
  };
}

const digits = (s: string) => s.replace(/\D/g, '');
/**
 * Saves what the buyer chose, and returns the key of the order to pay. Once there is a way to pay, its amount cannot change. So
 * another choice after that closes the old order and opens a new one, and money sent to the old account is still found.
 */
export async function decide(key: string, c: Choice): Promise<{ error: string } | { key: string; orderId: string }> {
  const first = await find(key);
  if (!first?.open) return { error: 'This checkout has closed. Write to us in the chat and we will open it again.' };
  const { areas, chances, planId, pickups } = await around(first);
  const phone = String(c.phone ?? '').trim().slice(0, 20);
  if (digits(phone).length < 10) return { error: 'We need a full phone number.' };
  const area = c.deliver ? areas.find((a) => a.id === c.zone) : undefined;
  const spot = c.deliver ? undefined : pickups.find((p) => p.area === c.pickup);
  if (c.deliver && !area) return { error: 'Where should it go? Choose the place.' };
  if (!c.deliver && !spot) return { error: 'Where will you pick it up?' };
  const street = String(c.address ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (area && street.length < 4) return { error: 'We need the street and the number.' };
  const place = area && (placesOf(area.area).find((p) => p === c.place) ?? (placesOf(area.area).length === 1 ? placesOf(area.area)[0] : undefined));
  if (area && !place && placesOf(area.area).length > 1) return { error: 'Where should it go? Choose the place.' };
  const receiver = String(c.receiver ?? '').replace(/[\s,]+/g, ' ').trim().slice(0, 60);
  const low = area && c.useChance ? withChance(area, chances) : null;
  const to = {
    area: area?.area ?? 'Pickup', phone, courier: area?.courier ?? '', delivery: low ?? area?.charge ?? 0, deliveryFull: area?.charge ?? 0, chance: low !== null,
    address: area ? [receiver && `for ${receiver}`, street, place && !street.toLowerCase().includes(place.toLowerCase()) && place].filter(Boolean).join(', ').slice(0, 300) : spot!.where,
    planId: low !== null && chances.used >= CHANCES ? planId : null, riderId: area?.rider_id ?? null,
  };
  // The chat knows what was chosen here, so it never puts an older address back.
  const told = JSON.stringify({ area: area?.area ?? spot!.area, address: area ? [street, place && !street.toLowerCase().includes(place.toLowerCase()) && place].filter(Boolean).join(', ') : '', phone, receiver, use_chance: to.chance });
  try {
    return await all(async (q) => {
      const o = await find(key, q, 'for update of o');
      if (!o?.open) throw new SoldOut();
      const same = o.decided_at && o.area === to.area && o.address === to.address && o.phone === to.phone && o.delivery === to.delivery && o.chance === to.chance;
      if (same) return { key, orderId: o.id };
      const [asked] = await q('select 1 from checkouts where order_id = $1 limit 1', [o.id]);
      await q(`update chats set draft = coalesce(draft, '{}'::jsonb) || $2::jsonb where id = $1`, [o.chat_id, told]);
      if (!asked) {
        await q(`update orders set area = $2, address = $3, phone = $4, courier = $5, delivery = $6, delivery_full = $7, chance = $8, plan_id = $9, rider_id = $10, gift = gift or $11,
            decided_at = now(), hold_until = greatest(hold_until, now() + interval '20 minutes') where id = $1`,
          [o.id, to.area, to.address, to.phone, to.courier, to.delivery, to.deliveryFull, to.chance, to.planId, to.riderId, receiver !== '']);
        return { key, orderId: o.id };
      }
      const lines = await q<{ itemId: string; size: string; quantity: number; price: number }>('select item_id as "itemId", size, quantity, price from order_lines where order_id = $1', [o.id]);
      await releaseUnpaid(q, o.chat_id);
      const next = randomBytes(18).toString('base64url');
      const orderId = await openOrder(q, { shopId: o.shop_id, chatId: o.chat_id, buyer: o.buyer, gift: o.gift || receiver !== '', note: o.note, lines, test: o.test, checkoutKey: next, decided: true, ...to });
      return { key: next, orderId };
    });
  } catch (e) {
    if (e instanceof SoldOut) return { error: 'This checkout has closed. Write to us in the chat and we will open it again.' };
    throw e;
  }
}

/** The ways to pay, once the buyer has chosen. */
export async function payFor(key: string, c: Choice): Promise<{ error: string } | { key: string; ways: Ways | null }> {
  const done = await decide(key, c);
  if ('error' in done) return done;
  try {
    const ways = await waysToPay(done.orderId);
    const o = await find(done.key);
    if (!ways && !(o && isTest(o))) return { error: 'We could not open the payment. Please try again.' };
    return { key: done.key, ways };
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return { error: 'The bank is slow just now. Please try again.' };
  }
}
/** Stands in for Bachs while there is no key. Returns the chat that has to hear about it. */
export async function practicePay(key: string) {
  const o = await find(key);
  return o?.open && o.decided_at && isTest(o) ? confirmPayment(o.id) : null;
}
/** More chances, for a buyer who asks for them on the page. Returns Bachs' page, or nothing when the stand-in has settled it. */
export async function buyMore(key: string): Promise<{ error: string } | { url: string | null }> {
  const o = await find(key);
  if (!o?.open) return { error: 'This checkout has closed. Write to us in the chat and we will open it again.' };
  const { areas, chances, planId } = await around(o);
  if (!(chances.plan === 'can' || chances.plan === 'offered') || !areas.some((a) => worthIt(a, chances))) return { error: 'There is nothing to add for you now.' };
  if (chances.plan === 'can') await offerPlan(run, o.chat_id, o, chances);
  const id = chances.plan === 'offered' ? planId! : (await around(o)).planId!;
  const [p] = await run<{ id: string; price: number; test: boolean }>('update chance_plans set yes_at = coalesce(yes_at, now()) where id = $1 returning id, price, test', [id]);
  try {
    const url = await planPage(p);
    if (!url && !isTest({ test: p.test })) return { error: 'We could not open the payment. Please try again.' };
    if (!url) await settlePlan(p.id);
    return { url };
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    return { error: 'The bank is slow just now. Please try again.' };
  }
}
export const stageOf = async (key: string) => (await checkoutOf(key))?.stage ?? 'over';
