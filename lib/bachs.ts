import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { run } from './db';
import { toTransfer } from './money';
import type { Bank, Ways } from './pay-text';
import { settle } from './payments';

const KEY = process.env.BACHS_SECRET_KEY ?? '';
/** A live key moves real money. Every other key is for Bachs' test side, called the sandbox. */
const LIVE = KEY.startsWith('sk_live_');
const BASE = process.env.BACHS_API ?? (LIVE ? 'https://api.bachs.io' : 'https://sandbox-api.bachs.io');
export const BACHS_ON = Boolean(KEY);
/** Test money never pays for a real order, and real money is never taken for a test. */
export const bachsTakes = (order: { test: boolean }) => BACHS_ON && order.test !== LIVE;

/** Bachs wants an email address for every payment. Asking the buyer for theirs would be one more step, so the receipts come to us. */
const RECEIPTS = process.env.RECEIPT_EMAIL || (LIVE ? '' : 'receipts@example.com');

/** What we read of Bachs' answers. The rest is ignored. */
type Session = {
  checkout_id: string; checkout_url?: string | null; status: string; payment_status?: string | null; amount?: string; currency?: string; reference?: string | null;
  charge?: { payment_id?: string | null; status?: string; payment_method?: string | null; amount?: string; amount_paid?: string | null; currency?: string; fees?: { amount?: string } | null; merchant_bears_cost?: boolean } | null;
};
type Confirmed = { next_step?: { bank_account?: Partial<Bank> | null } | null };

/** After a quiet spell Bachs once took 25 seconds to make an account. Giving up sooner costs the buyer the account in the chat. */
const PATIENCE = 45_000;
/**
 * `once` makes asking again safe: Bachs then repeats its first answer instead of doing it again. So only with `once` do we keep
 * asking while Bachs is slow or still busy with the first request. When Bachs says that it is down, two tries are enough.
 */
async function bachs<T = Session>(path: string, body?: object, once?: string): Promise<T> {
  const started = Date.now();
  for (let attempt = 0; ; attempt++) {
    let problem: string;
    let busy = false;
    try {
      const res = await fetch(`${BASE}/v1/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: `Bearer ${KEY}`, ...(body && { 'content-type': 'application/json' }), ...(once && { 'idempotency-key': once }) },
        body: body && JSON.stringify(body), signal: AbortSignal.timeout(once ? 20_000 : 10_000), cache: 'no-store',
      });
      const answer = (await res.json().catch(() => ({}))) as T & { detail?: unknown; error_code?: string };
      if (res.ok) return answer;
      problem = `Bachs ${res.status} ${answer.error_code ?? ''}: ${JSON.stringify(answer.detail ?? 'no details').slice(0, 200)}`;
      busy = answer.error_code === 'IDEMPOTENCY_IN_PROGRESS';
      if (res.status < 500 && !busy) throw new BachsRefused(problem);
    } catch (e) {
      if (e instanceof BachsRefused) throw e;
      problem = `Bachs: ${e instanceof Error ? e.name : 'no connection'}`;
      busy = e instanceof Error && e.name === 'TimeoutError';
    }
    if (once && busy ? Date.now() - started > PATIENCE : attempt >= 1) throw new Error(problem);
    await new Promise((r) => setTimeout(r, once && busy ? 2000 : 500));
  }
}
class BachsRefused extends Error {}

const shared = globalThis as { ahiaMethods?: { at: number; ids: Promise<string[] | undefined> } };
/** Every way to pay that our Bachs account has, without the transfer that is in the chat already. A new one at Bachs shows up here by itself. */
function otherMethods() {
  if (!shared.ahiaMethods || Date.now() - shared.ahiaMethods.at > 3_600_000) {
    const ids = bachs<{ payment_methods?: { id: string }[] }>('payment-methods')
      .then((a) => a.payment_methods?.map((m) => m.id).filter((id) => id !== 'NGN_BANK_TRANSFER'))
      .catch(() => { shared.ahiaMethods = undefined; return undefined; });
    shared.ahiaMethods = { at: Date.now(), ids };
  }
  return shared.ahiaMethods.ids;
}

const NAMES: [RegExp, string][] = [[/CARD/, 'Card'], [/BANK_TRANSFER/, 'bank transfer'], [/OPAY/, 'OPay'], [/USDT|CRYPTO/, 'USDT'], [/USDC|CRYPTO/, 'USDC']];
/** "Card, bank transfer, USDT or USDC": only what our Bachs account really has. Null when Bachs does not say in time. */
export async function payNames(): Promise<string | null> {
  if (!BACHS_ON) return null;
  const ids = await Promise.race([otherMethods(), new Promise<undefined>((r) => setTimeout(r, 1500))]);
  if (!ids || ids.length === 0) return null;
  const names = NAMES.filter(([x]) => x.test([...ids, 'NGN_BANK_TRANSFER'].join())).map(([, n]) => n);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0][0].toUpperCase() + names[0].slice(1);
}

type Way = 'page' | 'transfer';
const referenceOf = (orderId: string, way: Way) => (way === 'page' ? orderId : `${orderId}:transfer`);
type Row = { minutes: number; outside_id: string | null; url: string | null; bank: Bank | null };
/** Our note of one way to pay. It is written before Bachs is asked, so that asking again repeats the same words. */
async function note(orderId: string, way: Way, minutes: number) {
  await run('insert into checkouts (order_id, way, minutes) values ($1, $2, $3) on conflict do nothing', [orderId, way, minutes]);
  return (await run<Row>('select minutes, outside_id, url, bank from checkouts where order_id = $1 and way = $2', [orderId, way]))[0];
}
/**
 * The buyer pays Bachs' charge on a transfer in the chat, and the seller pays it on Bachs' page: cards, OPay and the rest.
 * We add it to the transfer ourselves, because the chat has to name the exact amount and Bachs' own sum can end in kobo. So
 * Bachs must never add one. `customer_bears_fee` is always sent, or a setting of the Bachs account could decide otherwise.
 */
const session = (orderId: string, way: Way, o: { total: number; number: number }, minutes: number, more: object) =>
  bachs('checkout-sessions', {
    pricing: { currency: 'NGN', amount: (way === 'transfer' ? toTransfer(o.total) : o.total).toFixed(2) }, customer_bears_fee: false, reference: referenceOf(orderId, way),
    metadata: { order_id: orderId, order_number: String(o.number) }, expires_in_minutes: minutes, ...(RECEIPTS && { customer: { email: RECEIPTS } }), ...more,
  }, `order_${orderId}_${way}`);

/** A bank account that takes this order's money and nothing else. Bachs sends a transfer of less than the price back to the buyer. */
async function accountFor(orderId: string, o: { total: number; number: number; minutes: number }): Promise<Bank | null> {
  if (!RECEIPTS) return null;
  const row = await note(orderId, 'transfer', o.minutes);
  if (row.bank) return row.bank;
  const made = await session(orderId, 'transfer', o, row.minutes, { ui_mode: 'custom' });
  // Saved before the account is asked for, so money sent to it is always found.
  await run(`update checkouts set outside_id = $2 where order_id = $1 and way = 'transfer'`, [orderId, made.checkout_id]);
  const { next_step } = await bachs<Confirmed>(`checkout-sessions/${encodeURIComponent(made.checkout_id)}/confirm`, { payment_method: 'NGN_BANK_TRANSFER', currency: 'NGN' }, `order_${orderId}_account`);
  const { bank_name, account_number, account_name } = next_step?.bank_account ?? {};
  if (!bank_name || !account_name || !/^\d{10}$/.test(account_number ?? '')) throw new Error('Bachs sent no bank account');
  const bank = { bank_name, account_number: account_number!, account_name, amount: toTransfer(o.total) };
  await run(`update checkouts set bank = $2 where order_id = $1 and way = 'transfer'`, [orderId, JSON.stringify(bank)]);
  return bank;
}

async function pageFor(orderId: string, o: { total: number; number: number; minutes: number }, only?: string[]): Promise<string> {
  const row = await note(orderId, 'page', o.minutes);
  if (row.url) return row.url;
  const made = await session(orderId, 'page', o, row.minutes, (only?.length ?? 0) > 0 ? { payment_method_types: only } : {});
  if (!made.checkout_url?.startsWith('https://') || !made.checkout_id) throw new Error('Bachs sent no payment page');
  await run(`update checkouts set outside_id = $2, url = $3 where order_id = $1 and way = 'page'`, [orderId, made.checkout_id, made.checkout_url]);
  return made.checkout_url;
}

/** The ways to pay an order, or null when it can no longer be paid. Asking twice gives the same ones. If one fails, the other still works. */
export async function waysToPay(orderId: string): Promise<Ways | null> {
  const [o] = await run<{ total: number; test: boolean; number: number; minutes: number }>(
    `select goods_total + delivery as total, test, number, greatest(1, ceil(extract(epoch from hold_until - now()) / 60))::int as minutes
     from orders where id = $1 and status = 'waiting' and hold_until > now()`, [orderId]);
  if (!o || !bachsTakes(o)) return null;
  const failed = (e: unknown) => { console.error(e instanceof Error ? e.message : e); return null; };
  // A page made without an account offers transfers itself. An account beside it would be a second one for the same order.
  const [page] = await run<Row>(`select url, (select bank from checkouts where order_id = $1 and way = 'transfer') as bank from checkouts where order_id = $1 and way = 'page' and url is not null`, [orderId]);
  if (page && !page.bank) return { bank: null, url: page.url };
  const bank = await accountFor(orderId, o).catch(failed);
  // Without an account in the chat, the page has to offer transfers too.
  const url = await pageFor(orderId, o, bank ? await otherMethods() : undefined).catch(failed);
  if (!bank && !url) throw new Error('Bachs gave no way to pay');
  return { bank, url };
}

/** The ways that were made when the message went out. Null when Bachs does not take this order, so something else has to stand in. */
export async function savedWays(order: { id: string; test: boolean }): Promise<Ways | null> {
  if (!bachsTakes(order)) return null;
  const rows = await run<Row>('select minutes, outside_id, url, bank from checkouts where order_id = $1', [order.id]);
  return { bank: rows.find((r) => r.bank)?.bank ?? null, url: rows.find((r) => r.url)?.url ?? null };
}

type Plan = { id: string; price: number; test: boolean };
const planReference = (id: string) => `plan:${id}`;
/** Bachs' page for more delivery chances. That money is Ahia's, so Ahia pays Bachs' charge. Asking twice gives the same page. Null when Bachs does not take it. */
export async function planPage(p: Plan): Promise<string | null> {
  if (!bachsTakes(p)) return null;
  const [old] = await run<{ url: string | null }>('select url from chance_plans where id = $1', [p.id]);
  if (old?.url) return old.url;
  const made = await bachs('checkout-sessions', {
    pricing: { currency: 'NGN', amount: p.price.toFixed(2) }, customer_bears_fee: false, reference: planReference(p.id), metadata: { plan_id: p.id }, expires_in_minutes: 1440,
    ...(RECEIPTS && { customer: { email: RECEIPTS } }),
  }, `plan_${p.id}`);
  if (!made.checkout_url?.startsWith('https://') || !made.checkout_id) throw new Error('Bachs sent no payment page');
  await run('update chance_plans set outside_id = $2, url = $3 where id = $1', [p.id, made.checkout_id, made.checkout_url]);
  return made.checkout_url;
}
/** Whether the whole price of a plan has come in. */
export const askPlan = async (p: { id: string; outside_id: string; price: number }) =>
  isSettled(await bachs(`checkout-sessions/${encodeURIComponent(p.outside_id)}`), planReference(p.id), p.price);

const DONE = ['succeeded', 'accepted', 'overpaid'];
/** Whether Bachs says that this order's whole price has come in. The price stays in naira, whatever the buyer paid with. */
export const isSettled = (s: Session, reference: string, total: number) =>
  s.status === 'completed' && s.payment_status === 'succeeded' && DONE.includes(s.charge?.status ?? '')
  && s.reference === reference && s.currency === 'NGN' && Number(s.amount) >= total;

/** What Bachs kept from the seller's price, in naira: nothing, when what the buyer paid on top covers it. Its part is given in the money the buyer used. */
export function chargeOf(s: Session, total: number): number | null {
  const c = s.charge;
  if (c?.merchant_bears_cost === false) return 0;
  const share = Number(c?.fees?.amount) / Number(c?.amount);
  const asked = Number(s.amount) || total;
  return share >= 0 && share < 1 ? Math.max(0, Math.round(share * asked - (asked - total))) : null;
}
/** What left the buyer's pocket, in naira. That is what goes back when they pay twice. */
const paidIn = (s: Session, total: number) => {
  const paid = Math.round(Number((s.charge?.currency === 'NGN' && s.charge.amount_paid) || s.amount));
  return paid >= total ? paid : total;
};

export type Came = { chat: string | null; twice?: { number: number; total: number; back: boolean } };
/**
 * Asks Bachs about one payment, and marks its order paid if Bachs says so. This is the only way an order gets paid with
 * Bachs: a notice or a screenshot only makes us ask. Returns who has to hear about it, or null when nothing came in.
 */
export async function askBachs(checkoutId: string): Promise<Came | null> {
  const [c] = await run<{ order_id: string; way: Way; total: number; number: number; test: boolean }>(
    `update checkouts c set checked_at = now() from orders o where o.id = c.order_id and c.outside_id = $1 and c.paid_at is null
     returning c.order_id, c.way, o.goods_total + o.delivery as total, o.number, o.test`, [checkoutId]);
  if (!c || !bachsTakes(c)) return null;
  const s = await bachs(`checkout-sessions/${encodeURIComponent(checkoutId)}`);
  if (!isSettled(s, referenceOf(c.order_id, c.way), c.total)) {
    if (s.status === 'completed') console.error(`Bachs: ${checkoutId} is completed but does not match its order, so nothing was marked paid`);
    return null;
  }
  const paymentId = s.charge?.payment_id ?? null;
  const paid = paidIn(s, c.total);
  const came = await settle(c.order_id, { checkoutId, paymentId, method: s.charge?.payment_method ?? null, charge: chargeOf(s, c.total), paid });
  if (!came?.twice) return came && { chat: came.chat };
  // The account and the page were both paid. The second one goes back by itself; OPay does not allow that, so then the owner is told.
  let refund: string | null = null;
  try {
    if (paymentId) refund = (await bachs<{ refund_id?: string }>('refunds', { charge_id: paymentId, reference: `${referenceOf(c.order_id, c.way)}:twice` }, `twice_${checkoutId}`)).refund_id ?? null;
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
  }
  if (refund) await run('update checkouts set refund_id = $2 where outside_id = $1', [checkoutId, refund]);
  return { chat: came.chat, twice: { number: c.number, total: paid, back: Boolean(refund) } };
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
