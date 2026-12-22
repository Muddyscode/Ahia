import { naira } from '@/lib/money';
import type { Area, ItemRow, ShopRow } from '@/lib/shop-data';
import type { OrderStatus } from '@/lib/orders';

/** Everything the agent may know in one chat, read fresh before every answer. */
export type View = {
  shop: ShopRow;
  items: ItemRow[];
  areas: Area[];
  /** Fixed answers the owner taught it. */
  lessons: { question: string; answer: string }[];
  /** Questions already passed to the owner. */
  asked: string[];
  orders: { number: number; status: OrderStatus; area: string; total: number; lines: { name: string; size: string; quantity: number }[] }[];
  waits: string[];
  haggle: Record<string, Haggle>;
  draft: Draft | null;
  talk: { who: 'buyer' | 'agent' | 'owner' | 'event'; body: string; shown: string[] }[];
};
export type Haggle = { round: number; said?: number };
export type Draft = {
  items?: { id: string; option?: string; qty: number; unit_price: number }[];
  buyer_name?: string; area?: string; address?: string; phone?: string; receiver?: string; gift?: boolean; note?: string; when?: string;
};
export type Answered = {
  reply: string;
  wants_pictures?: boolean;
  show?: string[];
  missing?: string[];
  tell_when_back?: { what: string; id?: string; option?: string }[];
  haggling?: { id: string; price: number }[];
  order?: Draft | null;
  send_payment?: boolean;
  ask_owner?: string | null;
};

/** A short name for an item in the prompt. It stays the same between messages. */
export const codeOf = (i: { id: string }) => i.id.slice(0, 8);
export const byCode = (v: View, code: unknown) => v.items.find((i) => codeOf(i) === code);
export const pickupOf = (shop: ShopRow) => (shop.pickup ? `Pickup${shop.place ? ` at ${shop.place}` : ''}` : null);

/** Bargaining comes down in steps. The model is only told the step it is on, so it cannot give away the lowest price early. */
const STEPS = [0.4, 0.75, 1];
export const LAST_ROUND = STEPS.length - 1;
export function canGoTo(item: { price: number; lowest: number }, round = 0) {
  const cut = (item.price - item.lowest) * STEPS[Math.min(round, LAST_ROUND)];
  return Math.max(item.lowest, Math.ceil((item.price - cut) / 100) * 100);
}
const roundOf = (v: View, item: ItemRow): Haggle => v.haggle[item.id] ?? { round: 0 };

const list = <T,>(x: T[] | null | undefined): T[] => (Array.isArray(x) ? x : []);

/** "Your payment is confirmed" is a claim. "Once your payment is confirmed" and "it has not come in" are not. */
const claimsPaid = (x: string) =>
  /\b(payment|money|transfer|alert)\b.{0,40}\b(confirmed|received|landed|entered|come in|came in|is in|don enter|don land)\b/i.test(x) &&
  !/\b(not|never|neva|once|when|until|till|after|before|if|as soon|yet|no|unless|only)\b|n['’]t\b/i.test(x);

/** What is wrong with an answer, in words the model can act on. Nothing goes to a buyer while this finds something. */
export function check(v: View, out: Answered): string[] {
  const bad: string[] = [];
  if (!out || typeof out.reply !== 'string' || !out.reply.trim()) return ['reply is empty'];
  if (out.reply.length > 1500) bad.push('reply is far too long');
  const paid = v.orders.some((o) => !['waiting', 'cancelled', 'refunded'].includes(o.status));
  if (!paid && out.reply.split(/[.!?\n]/).some(claimsPaid)) bad.push('no payment has been confirmed by Bachs, so do not say that money has arrived');

  for (const h of list(out.haggling)) {
    const item = byCode(v, h?.id);
    if (!item) { bad.push(`unknown item ${h?.id}`); continue; }
    const low = canGoTo(item, roundOf(v, item).round);
    if (!(Number(h.price) >= low)) bad.push(`${item.name} cannot go below ${naira(low)} in this message`);
  }

  if (!out.send_payment) return bad;
  const o = out.order;
  if (!o || !list(o.items).length) return [...bad, 'send_payment needs a full order'];
  const wanted: Record<string, number> = {};
  for (const l of o.items!) {
    const item = byCode(v, l?.id);
    if (!item) { bad.push(`unknown item ${l?.id}`); continue; }
    const size = l.option || 'one';
    const left = item.sizes.find((s) => s.size === size)?.left;
    const key = `${l.id}/${size}`;
    if (left === undefined) bad.push(`${item.name} needs a size: ${item.sizes.map((s) => s.size).join(', ')}`);
    else if (!Number.isInteger(l.qty) || l.qty < 1) bad.push('quantity must be a whole number');
    else if (key in wanted) bad.push(`put all of ${item.name} ${size} on one line`);
    else if (left < (wanted[key] = l.qty)) bad.push(`${item.name} ${size === 'one' ? '' : size} has only ${left} left`);
    const h = roundOf(v, item);
    const low = Math.min(canGoTo(item, h.round), h.said ?? Infinity);
    if (!Number.isInteger(l.unit_price) || l.unit_price < Math.max(low, item.lowest)) bad.push(`${item.name} cannot be sold at ${naira(Number(l.unit_price) || 0)}; not below ${naira(low)}`);
    else if (l.unit_price > item.price) bad.push(`${item.name} costs ${naira(item.price)}, not more`);
  }
  const pickup = pickupOf(v.shop);
  const areas = [...v.areas.map((a) => a.area), ...(pickup ? [pickup] : [])];
  if (!areas.includes(o.area ?? '')) bad.push(areas.length ? `area must be exactly one of: ${areas.join(' | ')}` : 'this shop has not said where it delivers yet; ask the owner with ask_owner');
  else if (!o.address && o.area !== pickup) bad.push('address is missing');
  if (String(o.phone ?? '').replace(/\D/g, '').length < 10) bad.push('a full phone number is missing');
  return bad;
}

/** Things that sound wrong but do no harm. The model gets one chance to reword them. */
export function soundsWrong(out: Answered) {
  const text = String(out?.reply ?? '');
  const bad: string[] = [];
  if ((text.match(/\?/g) ?? []).length > 1) bad.push('it asks more than one question; ask only the first one that matters and stop');
  if (/\b(the owner|my boss|our boss|the manager|my manager)\b/i.test(text)) bad.push('it mentions the owner or a boss; speak as the shop itself');
  return bad;
}

/** Pictures go out only when the buyer wanted them, not together with "Want to see them?". */
export function picturesIn(v: View, out: Answered): ItemRow[] {
  const offers = /\b(want|like|care|wan)\b[^.?!]{0,20}\b(see|look)\b[^.?!]*\?/i.test(out.reply);
  if (!out.wants_pictures || offers) return [];
  return list(out.show).map((c) => byCode(v, c)).filter((i): i is ItemRow => Boolean(i?.photo)).slice(0, 3);
}

/** The bargaining steps after this answer. */
export function haggleAfter(v: View, out: Answered) {
  const next = { ...v.haggle };
  for (const h of list(out.haggling)) {
    const item = byCode(v, h.id)!;
    const was = roundOf(v, item);
    next[item.id] = { round: was.round + 1, said: Math.min(was.said ?? Infinity, Math.round(Number(h.price))) };
  }
  return next;
}

export type Ask = (prompt: string) => Promise<Answered>;
/** One answer: ask, check, let the model correct itself once, and otherwise say something safe. */
export async function think(v: View, prompt: string, ask: Ask): Promise<Answered> {
  const first = await ask(prompt);
  const bad = [...check(v, first), ...soundsWrong(first)];
  if (!bad.length) return first;
  const second = await ask(`${prompt}\n\nYour last answer was ${JSON.stringify(first)}\nIt cannot be used: ${bad.join('; ')}. Write a new answer that fixes this. The buyer never saw the last one.`);
  const still = check(v, second);
  if (!still.length) return second;
  return { reply: 'One moment, let me sort this out for you. I will message you here.', ask_owner: `I could not finish a sale by myself: ${still.join('; ')}. What should I tell the buyer?` };
}
