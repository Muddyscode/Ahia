import 'server-only';
import type { AppKey } from '@/components/icons';
import { run } from './db';
import { SHOPS_OPEN } from './env';
import { itemsOf, leftOf, type ShopRow } from './shop-data';
import { botName } from './telegram-api';
import type { Shop } from './shops';

/** Only what a buyer may see. The lowest price and the exact counts never leave the server. */
export type PublicItem = { id: string; name: string; price: number; photo: string | null; sizes: string[]; left: 'none' | 'last' | 'some' };
export type PublicShop = Shop & { closed: boolean; app: AppKey; handle: string; bot: string | null; items: PublicItem[] };

export async function publicShop(slug: string): Promise<PublicShop | null> {
  if (!SHOPS_OPEN) return null;
  const [s] = await run<ShopRow>('select * from shops where slug = $1 and opened_at is not null', [slug]);
  if (!s) return null;
  const items = (await itemsOf(s.id)).map((i): PublicItem => ({
    id: i.id, name: i.name, price: i.price, photo: i.photo,
    sizes: i.sizes.filter((z) => z.left && z.size !== 'one').map((z) => z.size),
    left: leftOf(i) === 0 ? 'none' : leftOf(i) === 1 ? 'last' : 'some',
  }));
  return { slug: s.slug, name: s.name, line: s.line, colour: s.colour, closed: s.paused_at !== null || s.stopped_at !== null, app: s.chat_app, handle: s.chat_handle, bot: s.chat_app === 'tg' ? await botName() : null, items };
}

/** Opens the buyer's own chat app, with the first message already written where the app allows it. */
export function chatLink({ app, handle, bot, slug }: PublicShop, text: string, itemId = '') {
  // Ahia's own bot learns the shop and the item from the link.
  if (bot) return `https://t.me/${bot}?start=${slug}${itemId && `__${itemId.slice(0, 8)}`}`;
  const words = encodeURIComponent(text);
  if (app === 'wa') return `https://wa.me/${handle.replace(/\D/g, '')}?text=${words}`;
  if (app === 'tg') return `https://t.me/${encodeURIComponent(handle)}?text=${words}`;
  return `https://ig.me/m/${encodeURIComponent(handle)}`;
}
