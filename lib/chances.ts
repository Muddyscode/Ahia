import 'server-only';
import { sayToBuyer } from './send';
import { askPlan, BACHS_ON, planPage } from './bachs';
import { all, run, type Run } from './db';
import { CHANCES_IN, PLAN, planAdds, type Chances } from './delivery';
import { TEST_MODE } from './env';
import { naira } from './money';
import { telegram } from './telegram-api';

/** The chances of a month start again on the 1st, in Lagos. */
const MONTH = `date_trunc('month', now() at time zone 'Africa/Lagos') at time zone 'Africa/Lagos'`;
type Person = { app: string; app_user: string };

/** A delivery at the lowest price uses its chance when it is paid. If the money goes back, so does the chance, unless the rider went there and the buyer refused it. Another open order holds one. */
const USED = `o.chance and (o.status not in ('waiting', 'cancelled', 'refunded') or o.refused = 'buyer' or o.status = 'waiting' and o.hold_until > now() and o.chat_id <> $1)`;

/** How often one buyer may still have delivery at the lowest price. */
export async function chancesFor(chatId: string, shopId: string, person: Person): Promise<{ chances: Chances; planId: string | null }> {
  const on = PLAN.on && person.app === 'tg';
  const [[free], [plan]] = await Promise.all([
    run<{ used: number; month: number }>(
      `select count(*) filter (where o.plan_id is null and ($4::uuid is null or c.shop_id = $4))::int as used, count(*)::int as month from orders o join chats c on c.id = o.chat_id
       where c.app = $2 and c.app_user = $3 and coalesce(o.paid_at, now()) >= ${MONTH} and ${USED}`,
      [chatId, person.app, person.app_user, CHANCES_IN === 'shop' ? shopId : null]),
    on ? run<{ id: string; left: number; paid: boolean; fresh: boolean }>(
      `select * from (select p.id, p.extra - (select count(*)::int from orders o where o.plan_id = p.id and ${USED}) as left, p.paid_at is not null as paid,
         p.offered_at > now() - interval '1 day' as fresh, p.offered_at, p.ends_at from chance_plans p where p.app = $2 and p.app_user = $3) p
       where case when paid then ends_at > now() else offered_at > now() - interval '30 days' end order by paid desc, offered_at desc limit 1`, [chatId, person.app, person.app_user]) : [],
  ]);
  return {
    // Somebody who let the offer go is not asked again for 30 days.
    chances: { used: free.used, month: free.month, extra: plan?.paid ? Math.max(0, plan.left) : 0, plan: !on ? null : !plan ? 'can' : plan.paid ? 'paid' : plan.fresh ? 'offered' : null },
    planId: plan?.id ?? null,
  };
}

export const offerPlan = (q: Run, chatId: string, p: Person, c: Chances) =>
  q('insert into chance_plans (app, app_user, chat_id, price, extra, days, test) values ($1, $2, $3, $4, $5, $6, $7)', [p.app, p.app_user, chatId, PLAN.price, planAdds(c), PLAN.days, TEST_MODE]);

/** Sends the way to pay for more chances, under the words that the buyer has already got. */
export async function sendPlan(planId: string) {
  const [p] = await run<{ id: string; price: number; app_user: string; test: boolean }>('select id, price, app_user, test from chance_plans where id = $1 and paid_at is null', [planId]);
  if (!p) return;
  const url = await planPage(p);
  if (!url && !(TEST_MODE && p.test && !BACHS_ON)) throw new Error('There is no way to pay for more chances');
  const text = `Pay ${naira(p.price)}`;
  await telegram('sendMessage', { chat_id: p.app_user, text: `It is one payment, and it does not renew by itself.`, reply_markup: { inline_keyboard: [[url ? { text, web_app: { url } } : { text, callback_data: `plan:${p.id}` }]] } });
}

/** The money for more chances is in. Only an answer from Bachs, or the button that stands in for it, may call this. Safe to call twice. */
export async function settlePlan(planId: string) {
  const p = await all(async (q) => (await q<{ chat_id: string | null; extra: number; until: string }>(
    `update chance_plans set paid_at = now(), ends_at = now() + make_interval(days => days) where id = $1 and paid_at is null
     returning chat_id, extra, trim(to_char((now() + make_interval(days => days)) at time zone 'Africa/Lagos', 'FMDD FMMonth')) as until`, [planId]))[0]);
  if (p?.chat_id) await sayToBuyer(p.chat_id, `Your payment is in, thank you. You have ${p.extra} more low delivery prices until ${p.until}. Should we use one now?`);
  return Boolean(p);
}

/** Finds payments for chances, as findPayments does for orders. */
export async function findPlans() {
  if (!BACHS_ON) return;
  const open = await run<{ id: string; outside_id: string; price: number }>(
    `update chance_plans set checked_at = now() where id in (select id from chance_plans where paid_at is null and outside_id is not null and yes_at > now() - interval '2 days'
       and checked_at < now() - greatest(interval '4 seconds', (now() - yes_at) / 20) order by checked_at limit 2) returning id, outside_id, price`);
  for (const p of open) {
    try {
      if (await askPlan(p)) await settlePlan(p.id);
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
    }
  }
}

/** For Michael: how many buyers stop where more chances are offered. "Left" means that they bought nothing for a week after it. */
export const planCounts = async () => (await run<{ offered: number; yes: number; paid: number; stayed: number; gone: number }>(
  `select count(*)::int as offered, count(yes_at)::int as yes, count(paid_at)::int as paid,
     count(*) filter (where paid_at is null and bought)::int as stayed,
     count(*) filter (where paid_at is null and not bought and offered_at < now() - interval '7 days')::int as gone
   from (select p.*, exists (select 1 from orders o where o.chat_id = p.chat_id and o.paid_at between p.offered_at and p.offered_at + interval '7 days') as bought
         from chance_plans p where offered_at > now() - interval '30 days') x`))[0];
