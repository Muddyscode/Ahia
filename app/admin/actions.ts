'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/admin';
import { run } from '@/lib/db';

const CHANGES = {
  hold: 'ahia_holds_money = not ahia_holds_money',
  stop: 'stopped_at = case when stopped_at is null then now() end',
  check: 'checked_at = case when checked_at is null then now() end',
} as const;

export async function changeShop(d: FormData) {
  await requireAdmin();
  const which = String(d.get('which'));
  const id = String(d.get('id'));
  if (!Object.hasOwn(CHANGES, which) || !/^[0-9a-f-]{36}$/.test(id)) return;
  await run(`update shops set ${CHANGES[which as keyof typeof CHANGES]} where id = $1`, [id]);
  revalidatePath('/admin', 'layout');
}
