import 'server-only';
import { answer } from './agent/answer';
import { askBachs, BACHS_ON, chargeCard, type Came } from './bachs';
import { run } from './db';
import { savedText } from './pay-text';
import { payAnotherWay, sayToBuyer, sayTwice } from './send';

/** Tells the buyer that their money came in. A payment for something already paid gets fixed words, because it is about money going back. */
export async function tellBuyer({ chat, twice, saved, declined }: Came, tools?: Parameters<typeof answer>[1]) {
  if (!chat) return;
  if (declined) return void (await payAnotherWay(chat, declined, 'declined'));
  if (!twice) await answer(chat, tools);
  else await sayTwice(chat, twice);
  // Said once, when the card is kept, so they know that it is, what it does and how to undo it.
  if (saved) await sayToBuyer(chat, savedText(saved));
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
    `select outside_id from checkouts where paid_at is null and over_at is null and outside_id is not null and created_at > now() - interval '2 days'
       and checked_at < now() - greatest(interval '4 seconds', (now() - coalesce(yes_at, created_at)) / 20) order by checked_at limit 6`);
  // A yes whose charge we lost sight of: Bachs was down, or the site stopped in between.
  const lost = await run<{ order_id: string }>(`select order_id from checkouts where yes_at is not null and outside_id is null and paid_at is null and over_at is null and checked_at < now() - interval '30 seconds' order by checked_at limit 2`);
  const looks = [...lost.map((k) => () => chargeCard(k.order_id)), ...open.map((k) => () => askBachs(k.outside_id))];
  for (const look of looks) {
    try {
      const came = await look();
      if (came) await tellBuyer(came, tools);
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
    }
  }
}
