import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { run } from './db';
import { SITE_PUBLIC, SITE_URL } from './env';
import { confirmPayment } from './payments';

const KEY = process.env.BACHS_SECRET_KEY ?? '';
/** A live key moves real money. Every other key is for Bachs' test side, called the sandbox. */
const LIVE = KEY.startsWith('sk_live_');
const BASE = process.env.BACHS_API ?? (LIVE ? 'https://api.bachs.io' : 'https://sandbox-api.bachs.io');
export const BACHS_ON = Boolean(KEY);
/** Test money never pays for a real order, and real money is never taken for a test. */
export const bachsTakes = (order: { test: boolean }) => BACHS_ON && order.test !== LIVE;

/** What we read of a payment page. The rest is ignored. */
type Session = {
  checkout_id: string; checkout_url?: string; status: string; payment_status?: string | null; amount?: string; currency?: string; reference?: string | null;
  charge?: { payment_id?: string | null; status?: string } | null;
};

async function bachs(path: string, body?: object, once?: string): Promise<Session> {
  const res = await fetch(`${BASE}/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${KEY}`, ...(body && { 'content-type': 'application/json' }), ...(once && { 'idempotency-key': once }) },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000), cache: 'no-store',
  });
  const answer = (await res.json().catch(() => ({}))) as Session & { detail?: unknown; error_code?: string };
  if (!res.ok) throw new Error(`Bachs ${res.status} ${answer.error_code ?? ''}: ${JSON.stringify(answer.detail ?? 'no details').slice(0, 200)}`);
  return answer;
}

/** The page where this order is paid, or null when it can no longer be paid. Asking twice gives the same page. */
export async function payAt(orderId: string): Promise<string | null> {
  const [o] = await run<{ total: number; test: boolean; number: number; minutes: number }>(
    `select goods_total + delivery as total, test, number, greatest(1, ceil(extract(epoch from hold_until - now()) / 60))::int as minutes
     from orders where id = $1 and status = 'waiting' and hold_until > now()`, [orderId]);
  if (!o || !bachsTakes(o)) return null;
  await run('insert into checkouts (order_id, minutes) values ($1, $2) on conflict do nothing', [orderId, o.minutes]);
  const [page] = await run<{ url: string | null; minutes: number }>('select url, minutes from checkouts where order_id = $1', [orderId]);
  if (page.url) return page.url;
  const back = `${SITE_URL}/pay/${orderId}`;
  const made = await bachs('checkout-sessions', {
    pricing: { currency: 'NGN', amount: o.total.toFixed(2) },
    // Naira only, so the buyer sees the one price they agreed to.
    payment_method_types: ['NGN_CARD', 'NGN_BANK_TRANSFER', 'NGN_OPAY'],
    reference: orderId, metadata: { order_id: orderId, order_number: String(o.number) }, expires_in_minutes: page.minutes,
    // Bachs refuses addresses that only this computer can open.
    ...(SITE_PUBLIC && { success_url: back, cancel_url: back }),
  }, `order_${orderId}`);
  if (!made.checkout_url?.startsWith('https://') || !made.checkout_id) throw new Error('Bachs sent no payment page');
  await run('update checkouts set outside_id = $2, url = $3 where order_id = $1', [orderId, made.checkout_id, made.checkout_url]);
  return made.checkout_url;
}

const DONE = ['succeeded', 'accepted', 'overpaid'];
/** Whether Bachs says that this order's whole price has come in. */
export const isSettled = (s: Session, orderId: string, total: number) =>
  s.status === 'completed' && s.payment_status === 'succeeded' && DONE.includes(s.charge?.status ?? '')
  && s.reference === orderId && s.currency === 'NGN' && Number(s.amount) >= total;

/**
 * Asks Bachs about one payment page, and marks its order paid if Bachs says so. This is the only way an order gets paid with
 * Bachs: a notice, a buyer coming back or a screenshot only makes us ask. Returns the chat that has to hear about it.
 */
export async function askBachs(checkoutId: string): Promise<string | null> {
  const [c] = await run<{ order_id: string; total: number; test: boolean }>(
    `update checkouts c set checked_at = now() from orders o where o.id = c.order_id and c.outside_id = $1 and c.paid_at is null
     returning c.order_id, o.goods_total + o.delivery as total, o.test`, [checkoutId]);
  if (!c || !bachsTakes(c)) return null;
  const s = await bachs(`checkout-sessions/${encodeURIComponent(checkoutId)}`);
  if (!isSettled(s, c.order_id, c.total)) {
    if (s.status === 'completed') console.error(`Bachs: ${checkoutId} is completed but does not match its order, so nothing was marked paid`);
    return null;
  }
  // First the order, then our note of it. If we stop in between, the next look finishes it, and paying twice changes nothing.
  const chat = await confirmPayment(c.order_id);
  await run('update checkouts set paid_at = now(), payment_id = $2 where outside_id = $1', [checkoutId, s.charge?.payment_id ?? null]);
  return chat;
}

/** Whether a notice really comes from Bachs. `raw` has to be the exact text that was sent. */
export function signedByBachs(raw: string, header: string | null, secret = process.env.BACHS_WEBHOOK_SECRET ?? '', now = Date.now()) {
  if (!secret || !header) return false;
  const parts = header.split(',').map((p) => p.trim().split('=') as [string, string | undefined]);
  const at = parts.find(([k]) => k === 't')?.[1] ?? '';
  // An old notice may be a copy that somebody kept.
  if (!/^\d+$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const right = createHmac('sha256', secret).update(`${at}.${raw}`).digest();
  return parts.some(([k, v]) => k === 'v1' && /^[0-9a-f]{64}$/i.test(v ?? '') && timingSafeEqual(right, Buffer.from(v!, 'hex')));
}
