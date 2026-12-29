'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import type { Answer } from '@/components/ui/form';
import { answer } from '@/lib/agent/answer';
import { run } from '@/lib/db';
import { BACHS_ON, payAt } from '@/lib/bachs';
import { TEST_MODE } from '@/lib/env';
import { confirmPayment } from '@/lib/payments';

const CLOSED = { error: 'This payment is no longer open. Ask the shop for a new one.' };
/** Takes the buyer to the payment page at Bachs. */
export async function pay(_: Answer, d: FormData): Promise<Answer> {
  const id = String(d.get('id'));
  if (!/^[0-9a-f-]{36}$/.test(id)) return CLOSED;
  let url: string | null;
  try {
    url = await payAt(id);
  } catch (e) {
    console.error('Bachs:', e instanceof Error ? e.message : e);
    return { error: 'We could not open the payment page just now. Nothing was paid. Please try again in a moment.' };
  }
  if (!url) return CLOSED;
  redirect(url);
}

/** Stands in for Bachs while there is no key. Works on test orders in test mode, and nowhere else. */
export async function pretendToPay(_: Answer, d: FormData): Promise<Answer> {
  const id = String(d.get('id'));
  if (!TEST_MODE || BACHS_ON || !/^[0-9a-f-]{36}$/.test(id)) return { error: 'This works in test mode only.' };
  const [order] = await run(`select 1 from orders where id = $1 and test and status = 'waiting' and hold_until > now()`, [id]);
  if (!order) return CLOSED;
  const chat = await confirmPayment(id);
  if (chat) after(() => answer(chat, { pause: 0 }));
  revalidatePath(`/pay/${id}`);
}
