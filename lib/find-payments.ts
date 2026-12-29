import 'server-only';
import { after } from 'next/server';
import { answer } from './agent/answer';
import { askBachs, BACHS_ON } from './bachs';
import { run } from './db';

/** For the payment page: looks at once, but not more than every few seconds, however many people have it open. */
export async function lookAtPayment(orderId: string) {
  const [c] = await run<{ outside_id: string }>(`select outside_id from checkouts where order_id = $1 and outside_id is not null and paid_at is null and checked_at < now() - interval '3 seconds'`, [orderId]);
  if (!c) return;
  try {
    const chat = await askBachs(c.outside_id);
    if (chat) after(() => answer(chat, { pause: 0 }));
  } catch (e) {
    console.error('Bachs:', e instanceof Error ? e.message : e);
  }
}

/**
 * Finds payments that nobody told us about: the buyer closed the page, the notice got lost, or this is a laptop that Bachs
 * cannot reach. New pages are looked at often and old ones less and less. A transfer can still land after a page has closed.
 */
export async function findPayments(tools?: Parameters<typeof answer>[1]) {
  if (!BACHS_ON) return;
  const open = await run<{ outside_id: string }>(
    `select outside_id from checkouts where paid_at is null and outside_id is not null and created_at > now() - interval '2 days'
       and checked_at < now() - greatest(interval '8 seconds', (now() - created_at) / 20) order by checked_at limit 15`);
  for (const { outside_id } of open) {
    try {
      const chat = await askBachs(outside_id);
      if (chat) await answer(chat, tools);
    } catch (e) {
      console.error('Bachs:', e instanceof Error ? e.message : e);
    }
  }
}
