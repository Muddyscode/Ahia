import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { run } from './db';
import { naira } from './money';
import { telegram } from './telegram-api';

export type Rider = { id: string; name: string; phone: string; connected: boolean };
export const ridersOf = (shopId: string) => run<Rider>('select id, name, phone, telegram is not null as connected from riders where shop_id = $1 order by created_at', [shopId]);

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
/** A link that connects one rider's Telegram. It works once, for a day, because the seller has to pass it on. */
export async function riderLink(shopId: string, riderId: string) {
  const secret = randomBytes(16).toString('hex');
  const [mine] = await run(`update riders set link_hash = $3, link_until = now() + interval '1 day' where id = $2 and shop_id = $1 returning id`, [shopId, riderId, hash(secret)]);
  return mine ? `rider_${secret}` : null;
}
export async function connectRider(secret: string, person: string) {
  const [r] = await run<{ name: string; shop: string }>(
    `update riders r set telegram = $2, link_hash = null, link_until = null from shops s where s.id = r.shop_id and r.link_hash = $1 and r.link_until > now() returning r.name, s.name as shop`, [hash(secret), person]);
  return r ?? null;
}
export const isRider = async (person: string) => (await run('select 1 from riders where telegram = $1 limit 1', [person])).length > 0;

type Job = { id: string; number: number; shop: string; place: string; area: string; address: string; phone: string; buyer: string; delivery: number; telegram: string };
/**
 * The three things a rider hears, worked out from where the order stands. Each goes out once, and only for test orders until
 * Michael says that real riders may be written to.
 * - told: it is paid. Where to collect and which zone, but not yet whose door, because nobody has said that they are home.
 * - go: it is packed and the buyer can receive it, or the seller sends it anyway. Now the address and the number.
 * - off: the money goes back, so there is nothing to carry.
 */
const NEWS: [mark: 'rider_told_at' | 'rider_go_at' | 'rider_off_at', when: string, say: (j: Job) => string][] = [
  ['rider_told_at', `o.status in ('paid', 'packed')`,
    (j) => `New delivery from ${j.shop}, order ${j.number}. It is paid.\nCollect at ${j.place || 'the shop'}, going to ${j.area}. ${naira(j.delivery)} for the trip.\nPlease do not leave yet. I will tell you as soon as the buyer can receive it.`],
  ['rider_go_at', `(o.status = 'packed' and o.ready_at is not null or o.status = 'on_the_way')`,
    (j) => `Order ${j.number} from ${j.shop} can go now.\nTo ${[j.address || j.area, j.buyer, j.phone].filter(Boolean).join(', ')}.`],
  ['rider_off_at', `o.status in ('refund_asked', 'refunded', 'cancelled') and o.rider_told_at is not null and o.rider_go_at is null`,
    (j) => `Order ${j.number} from ${j.shop} is not going out any more. Please leave it.`],
];
/** Runs on the timer. A message that will not go is tried again the next time. */
export async function tellRiders() {
  for (const [mark, when, say] of NEWS) {
    const jobs = await run<{ id: string }>(
      `select o.id from orders o join riders r on r.id = o.rider_id where r.telegram is not null and o.test and o.${mark} is null and o.area <> 'Pickup' and ${when} order by o.paid_at limit 20`);
    for (const { id } of jobs) {
      // Marked first, so two timers never write twice.
      const [j] = await run<Job>(
        `update orders o set ${mark} = now() from riders r, shops s where o.id = $1 and r.id = o.rider_id and s.id = o.shop_id and r.telegram is not null and o.${mark} is null and ${when}
         returning o.id, o.number, s.name as shop, s.place, o.area, o.address, o.phone, o.buyer, o.delivery, r.telegram`, [id]);
      if (!j) continue;
      try {
        await telegram('sendMessage', { chat_id: j.telegram, text: say(j) });
      } catch (e) {
        const problem = e instanceof Error ? e.message : String(e);
        console.error('Could not tell the rider:', problem);
        await run(`update orders set ${mark} = null where id = $1`, [id]);
        // They closed the chat. The seller's page then shows them as not connected, and we stop trying.
        if (/: 40[013]\b/.test(problem)) await run('update riders set telegram = null where telegram = $1', [j.telegram]);
      }
    }
  }
}
