'use server';
import { DEMO_SHOP } from '@/lib/shops';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Answer } from '@/components/ui/form';
import { checkCode, requireOwner, sendCode } from '@/lib/auth';
import { all, run } from '@/lib/db';
import { readItem, saveItem } from '@/lib/items';
import { readMoney } from '@/lib/money';
import { SHOP_COOKIE, shopsOf } from '@/lib/my-shop';
import { readPhone } from '@/lib/phone';
import { itemsOf } from '@/lib/shop-data';

const text = (d: FormData, k: string, most = 80) => String(d.get(k) ?? '').trim().slice(0, most);
const one = <T extends string>(value: string, options: readonly T[]): T | null => options.find((o) => o === value) ?? null;

export async function askForCode(phoneText: string): Promise<{ phone?: string; code?: string; error?: string }> {
  const phone = readPhone(String(phoneText));
  if (!phone) return { error: 'That does not look like a Nigerian mobile number. Try it like 0803 555 0142.' };
  return { phone, ...(await sendCode(phone)) };
}

export async function enterCode(phone: string, code: string): Promise<{ error?: string }> {
  if (!readPhone(String(phone)) || !(await checkCode(String(phone), String(code).replace(/\D/g, '')))) {
    return { error: 'That code is not right, or it is too old. Check it, or ask for a new one.' };
  }
  redirect('/open');
}

/** The shop this owner is still setting up. */
async function draft() {
  const owner = await requireOwner();
  return { owner, shop: (await shopsOf(owner.id)).find((s) => !s.opened_at) };
}
async function next(shopId: string, step: number): Promise<never> {
  await run('update shops set setup_step = greatest(setup_step, $2) where id = $1', [shopId, step]);
  redirect(`/open?step=${step}`);
}

export async function saveShop(_: Answer, d: FormData): Promise<Answer> {
  const { owner, shop } = await draft();
  const name = text(d, 'name', 40);
  if (!name) return { error: 'Your shop needs a name.' };
  const sells = d.getAll('sells').map(String).slice(0, 8).map((s) => s.slice(0, 40));
  if (!sells.length) return { error: 'Tap at least one thing you sell.' };
  const values = [name, sells, text(d, 'place')];
  if (shop) {
    await run('update shops set name = $2, sells = $3, place = $4 where id = $1', [shop.id, ...values]);
    return next(shop.id, 2);
  }
  // A link people can say aloud. Shops with the same name get a short ending.
  const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
  for (const slug of [base, `${base}-${randomBytes(2).toString('hex')}`, `${base}-${randomBytes(4).toString('hex')}`]) {
    if (slug === DEMO_SHOP.slug) continue;
    const [made] = await run<{ id: string }>(
      'insert into shops (owner_id, slug, name, sells, place) values ($1, $2, $3, $4, $5) on conflict (slug) do nothing returning id', [owner.id, slug, ...values]);
    if (made) return next(made.id, 2);
  }
  return { error: 'We could not make a link for that name. Try a slightly different one.' };
}

export async function addFirstItem(_: Answer, d: FormData): Promise<Answer> {
  const { shop } = await draft();
  if (!shop) redirect('/open');
  const item = readItem(d);
  if ('error' in item) return item;
  await saveItem(shop.id, item);
  redirect('/open?step=2');
}
export async function goodsDone(): Promise<Answer> {
  const { shop } = await draft();
  if (!shop) redirect('/open');
  if (!(await itemsOf(shop.id)).length) return { error: 'Add at least one item first.' };
  return next(shop.id, 3);
}

export async function saveLowest(_: Answer, d: FormData): Promise<Answer> {
  const { shop } = await draft();
  if (!shop) redirect('/open');
  const items = await itemsOf(shop.id);
  const changes: [string, number][] = [];
  for (const i of items) {
    const lowest = readMoney(text(d, `lowest-${i.id}`));
    if (lowest === null || lowest === 0 || lowest > i.price) return { error: `Check the lowest price for ${i.name}. It cannot be more than the price.` };
    changes.push([i.id, lowest]);
  }
  await all(async (q) => {
    for (const [id, lowest] of changes) await q('update items set lowest = $3 where id = $2 and shop_id = $1', [shop.id, id, lowest]);
    await q('update shops set refund_wrong_item = $2 where id = $1', [shop.id, one(text(d, 'wrong'), ['refund', 'exchange']) ?? 'refund']);
  });
  return next(shop.id, 4);
}

export async function saveVoice(_: Answer, d: FormData): Promise<Answer> {
  const { shop } = await draft();
  if (!shop) redirect('/open');
  await run('update shops set voice = $2 where id = $1', [shop.id, one(text(d, 'voice'), ['friendly', 'direct', 'polished']) ?? 'friendly']);
  return next(shop.id, 5);
}

export async function saveApp(_: Answer, d: FormData): Promise<Answer> {
  const { shop } = await draft();
  if (!shop) redirect('/open');
  const app = one(text(d, 'app'), ['wa', 'tg', 'ig']);
  if (!app) return { error: 'Pick where buyers should write to you.' };
  const raw = text(d, 'handle');
  const handle = app === 'wa' ? readPhone(raw) : /^@?[A-Za-z0-9._]{3,32}$/.test(raw) ? raw.replace('@', '') : null;
  if (!handle) return { error: app === 'wa' ? 'Write the WhatsApp number, like 0803 555 0142.' : 'Write your username, like @zivawears.' };
  await run('update shops set chat_app = $2, chat_handle = $3 where id = $1', [shop.id, app, handle]);
  return next(shop.id, 6);
}

export async function openShop(_: Answer, d: FormData): Promise<Answer> {
  const { shop } = await draft();
  if (!shop) redirect('/open');
  if (!(await itemsOf(shop.id)).length) redirect('/open?step=2');
  if (!shop.chat_handle) redirect('/open?step=5');
  const number = text(d, 'number').replace(/\D/g, '');
  const [bank, holder] = [text(d, 'bank', 60), text(d, 'holder')];
  if (!bank || !holder) return { error: 'Fill in the bank and the name on the account.' };
  if (number.length !== 10) return { error: 'An account number has 10 digits.' };
  await run('update shops set bank_name = $2, bank_number = $3, bank_holder = $4, opened_at = now() where id = $1', [shop.id, bank, number, holder]);
  (await cookies()).set(SHOP_COOKIE, shop.id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 31536000 });
  redirect('/dashboard?new=1');
}
