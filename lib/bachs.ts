import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { run } from './db';
import { toTransfer } from './money';
import type { Bank, Card, Ways } from './pay-text';
import { settle } from './payments';
import { askForYes, cardOver, cardWorked, keepCard, type No } from './saved-cards';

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
type Charge = {
  payment_id?: string | null; status?: string; payment_method?: string | null; amount?: string; amount_paid?: string | null; currency?: string; fees?: { amount?: string } | null; merchant_bears_cost?: boolean;
  reference?: string | null; failure_message?: string | null; payment_method_details?: { type?: string; card?: { brand?: string | null; last4?: string | null } | null } | null;
};
type Session = {
  checkout_id: string; checkout_url?: string | null; status: string; payment_status?: string | null; amount?: string; currency?: string; reference?: string | null;
  charge?: Charge | null; customer?: { id?: string | null } | null;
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
      if (res.status < 500 && !busy) throw new BachsRefused(problem, res.status, answer.error_code ?? '');
    } catch (e) {
      if (e instanceof BachsRefused) throw e;
      problem = `Bachs: ${e instanceof Error ? e.name : 'no connection'}`;
      busy = e instanceof Error && e.name === 'TimeoutError';
    }
    if (once && busy ? Date.now() - started > PATIENCE : attempt >= 1) throw new Error(problem);
    await new Promise((r) => setTimeout(r, once && busy ? 2000 : 500));
  }
}
class BachsRefused extends Error {
  constructor(problem: string, readonly status: number, readonly code: string) { super(problem); }
}

const shared = globalThis as { ahiaMethods?: { at: number; ids: Promise<string[] | undefined> }; ahiaCards?: { at: number; ok: Promise<boolean> } };
/**
 * Whether kept cards can be used at all. A charge on one cannot say who pays Bachs' fee, so the Bachs account decides. If that is set to
 * the buyer, the bank would take more than the buyer said yes to. So then, or when we cannot tell, nobody is offered it.
 */
function cardsReady() {
  if (!shared.ahiaCards || Date.now() - shared.ahiaCards.at > 3_600_000) {
    const ok = bachs<{ fee_preference?: string; enabled_payment_methods?: { NGN_CARD?: { enabled?: boolean } } }>('accounts/checkout/settings').then((s) => {
      const fine = s.fee_preference === 'org_pays' && s.enabled_payment_methods?.NGN_CARD?.enabled === true;
      if (!fine) console.error('Bachs: saved cards are off. In the Bachs account, naira cards must be on and the business must pay the processing fee.');
      return fine;
    }).catch((e) => {
      shared.ahiaCards = undefined;
      console.error(`Saved cards are off, because the Bachs settings cannot be read. ${e instanceof Error ? e.message : e}`);
      return false;
    });
    shared.ahiaCards = { at: Date.now(), ok };
  }
  return shared.ahiaCards.ok;
}
/** The kept card to ask a yes for, or null when this order has to be paid another way. */
export const cardFor = async (order: { id: string; test: boolean }): Promise<Card | null> => (bachsTakes(order) && (await cardsReady()) ? askForYes(order.id) : null);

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

type Way = 'page' | 'transfer' | 'save' | 'card';
const referenceOf = (orderId: string, way: Way) => (way === 'page' ? orderId : `${orderId}:${way}`);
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

/** Bachs knows people by their email address. A new one for each kept card means a new person, so a card can never end up with someone else's. */
const KEEP = (orderId: string) => ({ save_payment_method: true, customer: { email: RECEIPTS.replace('@', `+${orderId}@`) } });
/** The page that keeps the card, for a buyer in a chat who has none yet. Only a naira card can be kept with a naira price. */
async function saveFor(orderId: string, o: { total: number; number: number; minutes: number }): Promise<string | null> {
  const [none] = await run(`select 1 from orders o join chats c on c.id = o.chat_id where o.id = $1 and c.app = 'tg' and not exists (select 1 from saved_cards s where s.chat_id = c.id and s.test = o.test)`, [orderId]);
  return none && RECEIPTS && (await cardsReady()) ? pageFor(orderId, o, ['NGN_CARD'], 'save') : null;
}

async function pageFor(orderId: string, o: { total: number; number: number; minutes: number }, only?: string[], way: 'page' | 'save' = 'page'): Promise<string> {
  const row = await note(orderId, way, o.minutes);
  if (row.url) return row.url;
  const made = await session(orderId, way, o, row.minutes, { ...((only?.length ?? 0) > 0 && { payment_method_types: only }), ...(way === 'save' && KEEP(orderId)) });
  if (!made.checkout_url?.startsWith('https://') || !made.checkout_id) throw new Error('Bachs sent no payment page');
  await run(`update checkouts set outside_id = $2, url = $3 where order_id = $1 and way = $4`, [orderId, made.checkout_id, made.checkout_url, way]);
  return made.checkout_url;
}

const keeping = (save: string | null) => (save ? { save } : {});
/** The ways to pay an order, or null when it can no longer be paid. Asking twice gives the same ones. If one fails, the other still works. */
export async function waysToPay(orderId: string): Promise<Ways | null> {
  const [o] = await run<{ total: number; test: boolean; number: number; minutes: number }>(
    `select goods_total + delivery as total, test, number, greatest(1, ceil(extract(epoch from hold_until - now()) / 60))::int as minutes
     from orders where id = $1 and status = 'waiting' and hold_until > now()`, [orderId]);
  if (!o || !bachsTakes(o)) return null;
  const failed = (e: unknown) => { console.error(e instanceof Error ? e.message : e); return null; };
  // A page made without an account offers transfers itself. An account beside it would be a second one for the same order.
  const [page] = await run<Row>(`select url, (select bank from checkouts where order_id = $1 and way = 'transfer') as bank from checkouts where order_id = $1 and way = 'page' and url is not null`, [orderId]);
  if (page && !page.bank) return { bank: null, url: page.url, ...keeping(await saveFor(orderId, o).catch(failed)) };
  const bank = await accountFor(orderId, o).catch(failed);
  // Without an account in the chat, the page has to offer transfers too.
  const [url, save] = await Promise.all([pageFor(orderId, o, bank ? await otherMethods() : undefined).catch(failed), saveFor(orderId, o).catch(failed)]);
  if (!bank && !url) throw new Error('Bachs gave no way to pay');
  return { bank, url, ...keeping(save) };
}

/** The ways that were made when the message went out. Null when Bachs does not take this order, so something else has to stand in. */
export async function savedWays(order: { id: string; test: boolean }): Promise<Ways | null> {
  if (!bachsTakes(order)) return null;
  const rows = await run<Row>(`select minutes, outside_id, url, bank from checkouts where order_id = $1 and way in ('page', 'transfer')`, [order.id]);
  return { bank: rows.find((r) => r.bank)?.bank ?? null, url: rows.find((r) => r.url)?.url ?? null };
}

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

export type Came = {
  chat: string | null; twice?: { number: number; total: number; back: boolean };
  /** A card that is kept from now on. */
  saved?: Card;
  /** The kept card did not pay this order. */
  declined?: string;
};
const LOST = ['failed', 'expired', 'cancelled'];
/** A charge on a kept card has no page at Bachs. This is what its page would say. */
const asSession = (p: Charge): Session => ({
  checkout_id: '', status: DONE.includes(p.status ?? '') ? 'completed' : 'open', payment_status: DONE.includes(p.status ?? '') ? 'succeeded' : p.status, amount: p.amount, currency: p.currency, reference: p.reference, charge: p,
});
/**
 * Asks Bachs about one payment, and marks its order paid if Bachs says so. This is the only way an order gets paid with
 * Bachs: a notice or a screenshot only makes us ask. Returns who has to hear about it, or null when nothing came in.
 */
export async function askBachs(checkoutId: string): Promise<Came | null> {
  const [c] = await run<Asked>(
    `update checkouts c set checked_at = now() from orders o where o.id = c.order_id and c.outside_id = $1 and c.paid_at is null
     returning c.order_id, c.way, o.goods_total + o.delivery as total, o.number, o.test`, [checkoutId]);
  if (!c || !bachsTakes(c)) return null;
  const s = c.way === 'card' ? asSession(await bachs<Charge>(`payments/${encodeURIComponent(checkoutId)}`)) : await bachs(`checkout-sessions/${encodeURIComponent(checkoutId)}`);
  return heard(checkoutId, c, s);
}
type Asked = { order_id: string; way: Way; total: number; number: number; test: boolean };
/** Acts on what Bachs said about one payment. */
async function heard(checkoutId: string, c: Asked, s: Session): Promise<Came | null> {
  if (!isSettled(s, referenceOf(c.order_id, c.way), c.total)) {
    if (c.way === 'card' && LOST.includes(s.charge?.status ?? '')) return noCharge(c.order_id, 'bank', s.charge?.failure_message);
    if (s.status === 'completed') console.error(`Bachs: ${checkoutId} is completed but does not match its order, so nothing was marked paid`);
    return null;
  }
  const paymentId = s.charge?.payment_id ?? null;
  const paid = paidIn(s, c.total);
  const came = await settle(c.order_id, { checkoutId, paymentId, method: s.charge?.payment_method ?? null, charge: chargeOf(s, c.total), paid });
  const saved = c.way === 'save' && came?.chat ? await keep(came.chat, c.test, s) : null;
  if (c.way === 'card') await cardWorked(c.order_id);
  if (!came?.twice) return came && { chat: came.chat, ...(saved && { saved }) };
  // The account and the page were both paid. The second one goes back by itself; OPay does not allow that, so then the owner is told.
  let refund: string | null = null;
  try {
    if (paymentId) refund = (await bachs<{ refund_id?: string }>('refunds', { charge_id: paymentId, reference: `${referenceOf(c.order_id, c.way)}:twice` }, `twice_${checkoutId}`)).refund_id ?? null;
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
  }
  if (refund) await run('update checkouts set refund_id = $2 where outside_id = $1', [checkoutId, refund]);
  return { chat: came.chat, twice: { number: c.number, total: paid, back: Boolean(refund) }, ...(saved && { saved }) };
}

/** Remembers the card of someone who paid with the button that keeps it. */
async function keep(chat: string, test: boolean, s: Session): Promise<Card | null> {
  const customer = s.customer?.id;
  const card = s.charge?.payment_method_details?.card;
  if (!customer || !card) { console.error('Bachs did not say which card to keep, so none was kept'); return null; }
  const saved = { brand: card.brand ?? '', last4: /^\d{4}$/.test(card.last4 ?? '') ? card.last4! : '' };
  await keepCard(chat, { ...saved, customer, test });
  return saved;
}

async function noCharge(orderId: string, why: No, said?: string | null): Promise<Came | null> {
  console.error(`Saved card: no charge (${why})${said ? `. ${said}` : ''}`);
  const chat = await cardOver(orderId, why);
  return chat ? { chat, declined: orderId } : null;
}

/** Bachs says these when the kept card is gone or can never be charged like this. */
const GONE = ['NO_SAVED_PAYMENT_METHOD', 'SAVED_PAYMENT_METHOD_NOT_FOUND', 'PAYMENT_METHOD_UNUSABLE', 'OFF_SESSION_NOT_SUPPORTED'];
/**
 * Charges the kept card for an order that has a yes. Safe to call again: Bachs takes one charge for one reference, and refuses
 * a second one before it touches the card. When it is not clear whether the charge was made, we look for it and never guess.
 */
export async function chargeCard(orderId: string): Promise<Came | null> {
  const [c] = await run<Asked & { customer_id: string; price: number; late: boolean }>(
    `update checkouts k set checked_at = now() from orders o where o.id = k.order_id and k.order_id = $1 and k.way = 'card'
       and k.yes_at is not null and k.outside_id is null and k.paid_at is null and k.over_at is null
     returning k.order_id, k.way, k.price as total, k.price, k.customer_id, k.yes_at < now() - interval '3 minutes' as late, o.number, o.test`, [orderId]);
  if (!c || !bachsTakes(c)) return null;
  const reference = referenceOf(orderId, 'card');
  let p: Charge | undefined;
  let refused: unknown;
  try {
    // The buyer cannot be left waiting. After a few minutes it is only looked for, and if it is not there, they pay another way.
    if (!c.late) p = await bachs<Charge>('charges', { customer: c.customer_id, amount: c.price.toFixed(2), currency: 'NGN', reference, description: `Order ${c.number}`, metadata: { order_id: orderId, order_number: String(c.number) } }, `order_${orderId}_card`);
  } catch (e) {
    refused = e;
  }
  if (!p?.payment_id) {
    const found = await bachs<{ items?: { id?: string; reference?: string }[] }>(`payments?search=${encodeURIComponent(reference)}`);
    const id = found.items?.find((x) => x.reference === reference)?.id;
    if (id) p = await bachs<Charge>(`payments/${encodeURIComponent(id)}`);
    else if (refused instanceof BachsRefused && [400, 401, 403, 404].includes(refused.status) && refused.code !== 'DUPLICATE_REFERENCE') return noCharge(orderId, GONE.includes(refused.code) ? 'card gone' : 'our side', refused.message);
    else if (c.late) return noCharge(orderId, 'our side', 'Bachs never got it');
    else throw refused ?? new Error('Bachs sent no charge');
  }
  const id = p.payment_id;
  if (!id) throw new Error('Bachs sent no charge');
  if (Number(p.amount) > c.price) console.error(`Bachs: the saved card is charged ${p.amount} for order ${c.number}, more than the ${c.price} that the buyer said yes to. Check who pays the fee in the Bachs account.`);
  await run(`update checkouts set outside_id = $2 where order_id = $1 and way = 'card'`, [orderId, id]);
  return heard(id, c, asSession(p));
}
/** Charges the card and waits a little for the bank, because the buyer is looking at the chat. 'working' when there is no answer yet; findPayments goes on asking. 'told' when Bachs' notice was faster than we were. */
export async function takeFromCard(orderId: string, looks = 5, pause = 1500): Promise<Came | 'told' | 'working'> {
  try {
    const came = await chargeCard(orderId);
    if (came) return came;
    for (let i = 0; i < looks; i++) {
      await new Promise((r) => setTimeout(r, pause));
      const [k] = await run<{ outside_id: string | null; done: boolean }>(`select outside_id, coalesce(paid_at, over_at) is not null as done from checkouts where order_id = $1 and way = 'card'`, [orderId]);
      if (k?.done) return 'told';
      const now = k?.outside_id ? await askBachs(k.outside_id) : null;
      if (now) return now;
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
  }
  return 'working';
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
