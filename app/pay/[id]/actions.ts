'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import type { Answer } from '@/components/ui/form';
import { answer } from '@/lib/agent/answer';
import { run } from '@/lib/db';
import { TEST_MODE } from '@/lib/env';
import { confirmPayment } from '@/lib/payments';

/** Stands in for Bachs. Works on test orders in test mode, and nowhere else. */
export async function pretendToPay(_: Answer, d: FormData): Promise<Answer> {
  const id = String(d.get('id'));
  if (!TEST_MODE || !/^[0-9a-f-]{36}$/.test(id)) return { error: 'This works in test mode only.' };
  const [order] = await run(`select 1 from orders where id = $1 and test and status = 'waiting' and hold_until > now()`, [id]);
  if (!order) return { error: 'This payment is no longer open. Ask the shop for a new one.' };
  const chat = await confirmPayment(id);
  if (chat) after(() => answer(chat, { pause: 0 }));
  revalidatePath(`/pay/${id}`);
}
