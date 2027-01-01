import 'server-only';
import { answer } from './agent/answer';
import { askBachs, BACHS_ON, type Came } from './bachs';
import { findPlans } from './chances';
import { run } from './db';
import { naira } from './money';
import { sayToBuyer } from './send';

/** Tells the buyer that their money came in. A payment for something already paid gets fixed words, because it is about money going back. */
export async function tellBuyer({ chat, twice }: Came, tools?: Parameters<typeof answer>[1]) {
  if (!chat) return;
  if (!twice) return answer(chat, tools);
  await sayToBuyer(chat, `Order ${twice.number} was paid already, and another ${naira(twice.total)} has come in for it. ${twice.back ? 'We are sending that back to you now.' : 'We will send that back to you and message you here.'}`);
}

/**
 * Finds payments that nobody told us about: the notice got lost, or this is a laptop that Bachs cannot reach. New ones are
 * looked at often and old ones less and less. A transfer can still land after its time is up.
 */
export async function findPayments(tools?: Parameters<typeof answer>[1]) {
  if (!BACHS_ON) return;
  // Runs every 5 seconds, so a new payment is asked about each time: whoever has just paid is looking at the chat. Six at a time keeps
  // this under the 100 questions a minute that Bachs allows.
  const open = await run<{ outside_id: string }>(
    `select outside_id from checkouts where paid_at is null and outside_id is not null and created_at > now() - interval '2 days'
       and checked_at < now() - greatest(interval '4 seconds', (now() - created_at) / 20) order by checked_at limit 6`);
  for (const { outside_id } of open) {
    try {
      const came = await askBachs(outside_id);
      if (came) await tellBuyer(came, tools);
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
    }
  }
  await findPlans();
}
