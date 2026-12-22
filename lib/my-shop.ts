import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { requireOwner } from './auth';
import { run } from './db';
import type { ShopRow } from './shop-data';

export const SHOP_COOKIE = 'ahia_shop';
export const shopsOf = cache((ownerId: string) => run<ShopRow>('select * from shops where owner_id = $1 order by created_at', [ownerId]));

/** The signed-in owner's shop. Every dashboard page and every change goes through here, so nobody can reach another owner's shop. */
export const myShop = cache(async (): Promise<ShopRow> => {
  const owner = await requireOwner();
  const shops = (await shopsOf(owner.id)).filter((s) => s.opened_at);
  const chosen = (await cookies()).get(SHOP_COOKIE)?.value;
  return shops.find((s) => s.id === chosen) ?? shops[0] ?? redirect('/open');
});
