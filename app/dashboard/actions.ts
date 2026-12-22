'use server';
import { randomInt } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { Answer } from '@/components/ui/form';
import { signOut } from '@/lib/auth';
import { run } from '@/lib/db';
import { TEST_MODE } from '@/lib/env';
import { readItem, saveItem } from '@/lib/items';
import { naira, readMoney } from '@/lib/money';
import { myShop, SHOP_COOKIE, shopsOf } from '@/lib/my-shop';
import { readPhone } from '@/lib/phone';
import { areasOf, itemsOf, moveOrder, recordPaidSale } from '@/lib/shop-data';
import { COLOURS } from '@/lib/shops';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const text = (d: FormData, k: string, most = 80) => String(d.get(k) ?? '').trim().slice(0, most);
const id = (d: FormData, k = 'id') => (UUID.test(text(d, k)) ? text(d, k) : '00000000-0000-0000-0000-000000000000');
const fresh = () => revalidatePath('/dashboard', 'layout');

/* ---------- orders ---------- */
export async function advance(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const to = (['packed', 'on_the_way', 'delivered'] as const).find((s) => s === text(d, 'to'));
  const moved = to && (await moveOrder(shop.id, id(d), to));
  fresh();
  if (!moved) return { error: 'This order has already moved on. Here is where it is now.' };
}
export async function askRefund(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const moved = await moveOrder(shop.id, id(d), 'refund_asked', text(d, 'reason', 300));
  fresh();
  return moved ? { done: 'It is on your refunds page. Nothing has been sent back yet.' } : { error: 'This order cannot be refunded.' };
}
export async function decideRefund(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const refund = text(d, 'decision') === 'refund';
  if (refund) {
    // Sending real money back goes through Bachs, which is not connected yet.
    const [order] = await run<{ test: boolean }>('select test from orders where id = $1 and shop_id = $2', [id(d), shop.id]);
    if (!order?.test) return { error: 'Real refunds are not switched on yet.' };
  }
  const moved = await moveOrder(shop.id, id(d), refund ? 'refunded' : 'delivered');
  fresh();
  if (!moved) return { error: 'This one has already been settled.' };
}

/* ---------- stock ---------- */
export async function changeCount(d: FormData) {
  const shop = await myShop();
  const by = text(d, 'by') === '1' ? 1 : -1;
  await run(
    `update stock s set left_count = greatest(0, left_count + $4) from items i
     where i.id = s.item_id and i.shop_id = $1 and s.item_id = $2 and s.size = $3`, [shop.id, id(d), text(d, 'size', 20), by]);
  fresh();
}
export async function saveStockItem(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const item = readItem(d);
  if ('error' in item) return item;
  const old = text(d, 'id') ? id(d) : undefined;
  const saved = await saveItem(shop.id, item, old);
  if (!saved) return { error: 'This item is no longer in your shop.' };
  fresh();
  if (!old) redirect('/dashboard/stock');
  return { done: 'Saved. Your shop page shows it now.' };
}
export async function removeItem(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  await run('update items set removed_at = now() where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
  redirect('/dashboard/stock');
}

/* ---------- delivery ---------- */
export async function addArea(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const area = text(d, 'area', 60);
  const charge = readMoney(text(d, 'charge') || '0');
  if (!area) return { error: 'Which area?' };
  if (charge === null) return { error: 'Write the charge in naira, such as 2,500.' };
  await run('insert into delivery_areas (shop_id, area, courier, charge) values ($1, $2, $3, $4)', [shop.id, area, text(d, 'courier', 60), charge]);
  fresh();
  return { done: `${area} added.` };
}
export async function removeArea(d: FormData) {
  const shop = await myShop();
  await run('delete from delivery_areas where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
}
export async function saveElsewhere(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  await run('update shops set elsewhere = $2 where id = $1', [shop.id, text(d, 'elsewhere', 300) || 'We do not deliver there yet.']);
  fresh();
  return { done: 'Saved.' };
}

/* ---------- switches ---------- */
export async function flip(d: FormData) {
  const shop = await myShop();
  const which = text(d, 'which');
  if (which === 'hold') await run('update shops set hold_money = not hold_money where id = $1', [shop.id]);
  if (which === 'courier') await run('update shops set ahia_pays_courier = not ahia_pays_courier where id = $1', [shop.id]);
  if (which === 'pause') await run('update shops set paused_at = case when paused_at is null then now() end where id = $1', [shop.id]);
  fresh();
}

/* ---------- teaching ---------- */
export async function teach(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const answer = text(d, 'answer', 600);
  if (!answer) return { error: 'Write the answer you would give.' };
  if (text(d, 'id')) await run('update lessons set answer = $3 where id = $2 and shop_id = $1', [shop.id, id(d), answer]);
  else {
    const question = text(d, 'question', 200);
    if (!question) return { error: 'What would a buyer ask?' };
    await run('insert into lessons (shop_id, question, answer) values ($1, $2, $3)', [shop.id, question, answer]);
  }
  fresh();
  return { done: 'Saved for good.' };
}
export async function forget(d: FormData) {
  const shop = await myShop();
  await run('delete from lessons where id = $2 and shop_id = $1', [shop.id, id(d)]);
  fresh();
}

/* ---------- shop page and settings ---------- */
export async function saveLook(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const colour = text(d, 'colour');
  const name = text(d, 'name', 40);
  if (!Object.hasOwn(COLOURS, colour)) return { error: 'Pick one of the six colours.' };
  if (!name) return { error: 'Your shop needs a name.' };
  await run('update shops set colour = $2, name = $3, line = $4 where id = $1', [shop.id, colour, name, text(d, 'line', 120)]);
  fresh();
  return { done: 'Saved. Your page wears it now.' };
}
export async function saveSettings(_: Answer, d: FormData): Promise<Answer> {
  const shop = await myShop();
  const app = (['wa', 'tg', 'ig'] as const).find((a) => a === text(d, 'app'));
  const raw = text(d, 'handle');
  const handle = app === 'wa' ? readPhone(raw) : /^@?[A-Za-z0-9._]{3,32}$/.test(raw) ? raw.replace('@', '') : null;
  if (!app || !handle) return { error: app === 'wa' ? 'Write the WhatsApp number, like 0803 555 0142.' : 'Write your username, like @zivawears.' };
  const voice = (['friendly', 'direct', 'polished'] as const).find((v) => v === text(d, 'voice')) ?? shop.voice;
  await run('update shops set chat_app = $2, chat_handle = $3, voice = $4 where id = $1', [shop.id, app, handle, voice]);
  fresh();
  return { done: 'Saved.' };
}
export async function switchShop(d: FormData) {
  const shop = await myShop();
  const other = (await shopsOf(shop.owner_id)).find((s) => s.id === id(d) && s.opened_at);
  if (other) (await cookies()).set(SHOP_COOKIE, other.id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 31536000 });
  fresh();
  redirect('/dashboard');
}
export async function leave() {
  await signOut();
  redirect('/');
}

/* ---------- pretend sales, in test mode only ---------- */
const BUYERS = ['Bisi Adeyemi', 'Chidi Okafor', 'Halima Bello', 'Femi Ojo', 'Ngozi Eze', 'Tunde Alabi', 'Amaka Obi'];
export async function pretendSale(_: Answer): Promise<Answer> {
  if (!TEST_MODE) return { error: 'Pretend sales are for test shops only.' };
  const shop = await myShop();
  if (shop.stopped_at) return { error: 'Ahia has stopped sales in this shop.' };
  if (shop.paused_at) return { error: 'Your shop is paused, so nobody can buy.' };
  const choices = (await itemsOf(shop.id)).flatMap((i) => i.sizes.filter((s) => s.left > 0).map((s) => ({ i, size: s.size })));
  if (!choices.length) return { error: 'Everything is finished. Add stock and try again.' };
  const { i, size } = choices[randomInt(choices.length)];
  const buyer = BUYERS[randomInt(BUYERS.length)];
  const areas = await areasOf(shop.id);
  const area = areas.length ? areas[randomInt(areas.length)] : null;
  const place = area?.area ?? 'I will pick it up';
  const bargained = i.lowest < i.price && randomInt(2) === 1;
  const price = bargained ? i.price - Math.floor((i.price - i.lowest) / 200) * 100 : i.price;
  const total = price + (area?.charge ?? 0);
  const app = (['wa', 'tg', 'ig'] as const)[randomInt(3)];
  const sold = await recordPaidSale(
    shop.id,
    { buyer, phone: '', address: '', app, appUser: `test-${buyer}`, gift: randomInt(4) === 0, itemId: i.id, size, quantity: 1, price, area, test: true },
    [
      ['buyer', `Hi, is the ${i.name.toLowerCase()} still available${size === 'one' ? '' : ` in ${size}`}?`],
      ['agent', `Yes, we have it. ${naira(i.price)}. Where should we bring it?`],
      ['buyer', bargained ? `${place}. Can you do something for me?` : place],
      ['agent', `${naira(total)} for everything${area ? ', delivery inside' : ', and you can pick it up at the shop'}.`],
      ['event', `Pretend payment of ${naira(total)} confirmed`],
      ['agent', 'We have your payment, thank you! We are getting it ready now.'],
    ],
  );
  fresh();
  return sold ? { done: `${buyer} just bought ${i.name}. ${naira(total)}.` } : { error: 'Somebody else got the last one first. Try again.' };
}
