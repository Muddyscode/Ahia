import 'server-only';
import type { Run } from './db';
import { all } from './db';
import { readMoney } from './money';

export type ItemInput = { name: string; about: string; price: number; lowest: number; sizes: { size: string; left: number }[]; photo: Buffer | null };

/** Reads "40:2, 41, 42:0" or just "5". A size without a number means one. */
export function readSizes(text: string): ItemInput['sizes'] | null {
  const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 40) return null;
  const sizes = parts.map((p) => {
    const m = p.match(/^([^:]{1,20}?)\s*(?::\s*(\d{1,5}))?$/);
    return m && { size: m[1].trim(), left: m[2] === undefined ? 1 : Number(m[2]) };
  });
  if (sizes.some((s) => !s) || new Set(sizes.map((s) => s!.size)).size !== sizes.length) return null;
  return sizes as ItemInput['sizes'];
}

/** The browser sends a small JPEG. Anything else is refused, whatever it calls itself. */
function readPhoto(text: string): Buffer | null | 'bad' {
  if (!text) return null;
  const m = text.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
  if (!m || m[1].length > 900_000) return 'bad';
  const bytes = Buffer.from(m[1], 'base64');
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : 'bad';
}

export function readItem(data: FormData): ItemInput | { error: string } {
  const text = (k: string) => String(data.get(k) ?? '').trim();
  const name = text('name').slice(0, 80);
  if (!name) return { error: 'What is it called?' };
  const price = readMoney(text('price'));
  if (price === null || price === 0) return { error: 'Write the price in naira, such as 20,000.' };
  const lowest = text('lowest') ? readMoney(text('lowest')) : price;
  if (lowest === null || lowest === 0 || lowest > price) return { error: 'Your lowest price cannot be more than the price.' };
  const count = text('count');
  if (count && !/^\d{1,5}$/.test(count)) return { error: 'How many do you have? Write a number.' };
  const sizes = text('sizes') ? readSizes(text('sizes')) : [{ size: 'one', left: count ? Number(count) : 1 }];
  if (!sizes) return { error: 'Write sizes like this: 40:2, 41:1, 42:3' };
  const photo = readPhoto(text('photo'));
  if (photo === 'bad') return { error: 'We could not read that photo. Try another one.' };
  return { name, about: text('about').slice(0, 600), price, lowest, sizes, photo };
}

export function saveItem(shopId: string, input: ItemInput, itemId?: string) {
  return all(async (q: Run) => {
    const [row] = itemId
      ? await q<{ id: string }>('update items set name = $3, about = $4, price = $5, lowest = $6 where id = $2 and shop_id = $1 and removed_at is null returning id', [shopId, itemId, input.name, input.about, input.price, input.lowest])
      : await q<{ id: string }>('insert into items (shop_id, name, about, price, lowest) values ($1, $2, $3, $4, $5) returning id', [shopId, input.name, input.about, input.price, input.lowest]);
    if (!row) return null;
    await q('delete from stock where item_id = $1 and size <> all($2)', [row.id, input.sizes.map((s) => s.size)]);
    for (const [i, s] of input.sizes.entries())
      await q('insert into stock values ($1, $2, $3, $4) on conflict (item_id, size) do update set position = excluded.position, left_count = excluded.left_count', [row.id, s.size, i, s.left]);
    if (input.photo) await q(`insert into photos values ($1, 'image/jpeg', $2) on conflict (item_id) do update set bytes = excluded.bytes, changed_at = now()`, [row.id, input.photo]);
    return row.id;
  });
}
