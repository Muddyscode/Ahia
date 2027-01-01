import type { Chances } from '@/lib/delivery';
import { naira, toTransfer } from '@/lib/money';
import type { Area, ItemRow, Pickup, ShopRow } from '@/lib/shop-data';
import { placesOf } from '@/lib/zones';
import { COUNTED, type OrderStatus } from '@/lib/orders';
import { checkMoments, deliveryOf, deliveryPrices, tidyMoments, type Reason, type Receive } from './moments';

/** Everything the agent may know in one chat, read fresh before every answer. */
export type View = {
  shop: ShopRow;
  items: ItemRow[];
  areas: Area[];
  /** Where the seller lets buyers collect. None given means the shop's own place. */
  pickups?: Pickup[];
  chances?: Chances;
  /** Delivery, the address and the payment are settled on the checkout page, and not in the chat. */
  checkout?: boolean;
  /** They went quiet, and we have asked what stopped them. */
  leaver?: boolean;
  /** Fixed answers the owner taught it. */
  lessons: { question: string; answer: string }[];
  /** Questions already passed to the owner. */
  asked: string[];
  orders: { number: number; status: OrderStatus; area: string; address?: string; phone?: string; paid_at?: Date | string | null; total: number; goods?: number; /** Whether they have said that a packed order can come now. */ ready?: 'asked' | 'later' | 'yes' | null; lines: { name: string; size: string; quantity: number }[] }[];
  waits: string[];
  haggle: Record<string, Haggle>;
  draft: Draft | null;
  talk: { who: 'buyer' | 'agent' | 'owner' | 'event'; body: string; shown: string[] }[];
};
export type Haggle = { round: number; said?: number };
export type Draft = {
  items?: { id: string; option?: string; qty: number; unit_price: number }[];
  buyer_name?: string; area?: string; address?: string; phone?: string; receiver?: string; gift?: boolean; note?: string; when?: string;
  /** Whether this delivery uses one of their chances, which brings it down to the rider's lowest price. */
  use_chance?: boolean | null;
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
  /** The buyer wants their money back for one of their paid orders. The owner decides. */
  refund?: { order: number; reason: string } | null;
  /** Another size for something they have paid for. It works until the shop packs it. */
  change_size?: { order: number; id: string; from: string; to: string } | null;
  /** They want delivery to a place that has no charge yet. The owner gets the question. */
  price_for?: string | null;
  /** Whether a packed order can be received now. */
  receive?: Receive | null;
  /** What stopped them from buying, once we have asked. */
  why_left?: { reason: Reason; said?: string } | null;
  /** They want more chances than a month has: we tell them what that costs, or they have said yes to it. */
  more_chances?: 'ask' | 'yes' | null;
};

/** A short name for an item in the prompt. It stays the same between messages. */
export const codeOf = (i: { id: string }) => i.id.slice(0, 8);
export const byCode = (v: View, code: unknown) => v.items.find((i) => codeOf(i) === code);
/** Every place a buyer can collect from, by the name it has in an order. Empty when the seller only delivers. */
export const pickupsOf = (v: Pick<View, 'shop' | 'pickups'>): { area: string; where: string }[] =>
  !v.shop.pickup ? [] : v.pickups !== undefined && v.pickups.length > 0 ? v.pickups.map((p) => ({ area: `Pickup at ${p.name}`, where: [p.name, p.address].filter(Boolean).join(', ') }))
    : [{ area: `Pickup${v.shop.place ? ` at ${v.shop.place}` : ''}`, where: v.shop.place }];
function findPickup(v: Pick<View, 'shop' | 'pickups'>, said: string) {
  const all = pickupsOf(v);
  const fits = all.filter((p) => same(p.area, said));
  const near = fits.length ? fits : all.filter((p) => said.includes(p.area.slice(10).toLowerCase()) || p.where.toLowerCase().includes(said.replace(/^.*?pick\s?-?up( at| from)?\s*/, '') || '\n'));
  return all.length === 1 ? all[0] : near.length === 1 ? near[0] : undefined;
}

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
const soundsPaid = (x: string) =>
  /\b(payment|money|transfer|alert)\b.{0,40}\b(confirmed|received|landed|entered|come in|came in|is in|don enter|don land)\b/i.test(x)
    || /\b(received|confirmed|gotten|got|seen|see|don get|don see|don receive)\b.{0,25}\b(payment|money|transfer|alert)\b/i.test(x)
    || /\b(thanks|thank you) for (paying|your payment|the payment)\b/i.test(x)
    || /\byou(['’]ve| have)? paid\b/i.test(x);
const claimsPaid = (x: string) => soundsPaid(x) &&
  !/\b(not|never|neva|once|when|until|till|after|before|if|as soon|yet|no|unless|only)\b|n['’]t\b/i.test(x);

const same = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();
/** "Make it 44" after paying for the 43 is another size, not another sale. The model sometimes asks for the money again. */
function swapped(v: View, o: Draft) {
  if (/\b(another|also|too|add|more|extra|second|plus|as well|buy|order)\b/i.test(lately(v).at(-1) ?? '')) return;
  const [l, ...others] = list(o.items);
  const item = byCode(v, l?.id);
  if (!item || others.length) return;
  for (const p of v.orders) {
    const line = p.status === 'paid' ? p.lines.find((x) => x.name === item.name && x.size !== l.option) : undefined;
    if (line && l.option && item.sizes.some((s) => s.size === l.option)) return { order: p.number, id: l.id, from: line.size, to: l.option };
  }
}
/** Models write "Yaba" for "Yaba, Surulere, Ikeja", or leave out the size of something that has none. Both are clear enough. */
export function findArea(v: Pick<View, 'areas'>, name?: string | null) {
  const said = String(name ?? '').toLowerCase().trim();
  if (!said) return;
  const fits = v.areas.filter((a) => same(a.area, said));
  // "GRA" is one of the places in "GRA, Rumuola", and not part of "Nigeria". Whole words decide before a part of one does.
  const flatWords = (p: string) => ` ${p.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const word = fits.length ? fits : v.areas.filter((a) => placesOf(a.area).some((p) => flatWords(said).includes(flatWords(p))));
  const near = word.length ? word : v.areas.filter((a) => a.area.toLowerCase().includes(said) || said.includes(a.area.toLowerCase()));
  return near.length === 1 ? near[0] : undefined;
}
export function tidy(v: View, answer: Answered): Answered {
  const out = tidyMoments(v, answer);
  const o = out?.order;
  if (!o || typeof o !== 'object') return out;
  const items = list(o.items).map((l) => {
    const sizes = byCode(v, l?.id)?.sizes ?? [];
    const size = sizes.length === 1 && sizes[0].size === 'one' ? 'one' : sizes.find((s) => same(s.size, String(l?.option ?? '')))?.size;
    return { ...l, option: size ?? l?.option };
  }).map((l) => (l.qty > 1 && !wantsSeveral(v, o) ? { ...l, qty: 1 } : l)); // the 3 of "3 Allen Avenue"
  const said = String(o.area ?? '').toLowerCase().trim();
  let area = o.area;
  if (/pick\s?-?up/.test(said)) area = findPickup(v, said)?.area ?? area;
  else area = findArea(v, said)?.area ?? area;
  const order = { ...o, items, area };
  const change_size = out.send_payment ? swapped(v, order) : undefined;
  if (change_size) return { ...out, reply: inPidgin(v.talk) ? `No wahala, e don be size ${change_size.to}. You no go pay again.` : `Done, it is size ${change_size.to} now. Nothing more to pay.`, order: null, send_payment: false, change_size };
  // One payment button is enough, unless they ask for it again or the order has changed.
  const sent = v.orders.find((x) => x.status === 'waiting');
  const again = /\b(pay|payment|link|button|again|resend|send|expired?|account)\b/i.test(lately(v).at(-1) ?? '');
  const same_order = sent && sameGoods(v, order, sent) && (v.checkout ? sent.goods === totalOf(v, order) - deliveryOf(v, order) : sent.total === totalOf(v, order) && sent.area === (area ?? ''));
  const send_payment = out.send_payment && !(same_order && !again);
  return { ...out, order, send_payment };
}
export const totalOf = (v: View, o: Draft) => list(o.items).reduce((t, l) => t + l.unit_price * l.qty, 0) + deliveryOf(v, o);

/** Where an order goes, as it is kept in the records. */
export const addressOf = (o: Draft) => [o.receiver && `for ${o.receiver}`, o.address].filter(Boolean).join(', ').slice(0, 300);
/** An open order that keeps its goods and price, but goes to another address or phone number now. Paid is fine too, until it is packed. */
export function corrected(v: View, o?: Draft | null) {
  if (!o || !o.address || String(o.phone ?? '').replace(/\D/g, '').length < 10) return;
  const at = v.orders.find((x) => ['waiting', 'paid'].includes(x.status) && x.area === o.area && sameGoods(v, o, x));
  return at && (at.address !== addressOf(o) || at.phone !== String(o.phone).slice(0, 20)) ? at : undefined;
}

const sentences = (s: string) => s.match(/[^.!?\n]+(?:[.!?]+(?=\s|$)|[.!?](?=\S)|\n|$)/g) ?? [];
/** Every price in a message: "₦22,500", "22500" and "22.5k" are all 22500. A phone number is not one. */
const pricesIn = (s: string) => [...s.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(k\b)?(?![\d])/g)]
  .map((m) => Math.round(Number(m[1]) * (m[2] ? 1000 : 1))).filter((n) => n >= 1000 && n < 100_000_000);
/** The goods, the address and the total stand under this message by themselves, so what the model says about them again is left out. */
export function saysOnce(v: View, out: Answered): Answered {
  if (!out?.reply || !out.send_payment || !out.order) return out;
  const total = totalOf(v, out.order) - (v.checkout ? deliveryOf(v, out.order) : 0);
  const sizes = list(out.order.items).map((l) => l.option || 'one').filter((s) => s !== 'one');
  const rest = sentences(out.reply).filter((x) => !pricesIn(x).some((p) => p === total || p === toTransfer(total)) && !sizes.some((s) => names(x, s)) && !/\b(all set|e don set)\b/i.test(x)).join('').trim();
  return { ...out, reply: rest || (inPidgin(v.talk) ? 'E don set.' : 'All set.') };
}

/** The price a buyer named for this item in their latest message, if they named one: "320" for a ₦330,000 phone is ₦320,000. */
export function offerIn(message: string, price: number): number | null {
  for (const m of message.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(k\b)?/g)) {
    for (const n of m[2] ? [Number(m[1]) * 1000] : [Number(m[1]), Number(m[1]) * 1000]) if (n >= price * 0.4 && n <= price) return Math.round(n);
  }
  return null;
}

/** What the buyer has just offered for an item, and whether it can be taken. */
export function offerFor(v: View, i: ItemRow) {
  const last = v.talk.filter((m) => m.who === 'buyer').at(-1)?.body ?? '';
  const offer = i.lowest < i.price ? offerIn(last, i.price) : null;
  if (offer === null) return null;
  return { offer, take: offer >= canGoTo(i, roundOf(v, i).round) };
}

const lately = (v: View) => v.talk.filter((m) => m.who === 'buyer').slice(-3).map((m) => m.body.toLowerCase());
/** "I have paid", while nothing has come in. A question or a promise is not one. */
export const saysTheyPaid = (v: View) =>
  /\b(i(['’]ve| have| don)?( already| just)? (paid|sent (it|the money)|transferred|transfer am|pay am)|(payment|transfer) (sent|successful|done|made)|don (pay|transfer|send am)|(see|check) (the|my|your) (alert|receipt))\b/i.test(v.talk.filter((m) => m.who === 'buyer').at(-1)?.body ?? '')
  && !/\b(once|when|if|after|will|not|never|haven)\b|n['’]t\b/i.test(v.talk.filter((m) => m.who === 'buyer').at(-1)?.body ?? '');
const HEALTH = /allerg|react(s|ion)? to|intoleran|pregnan|diabet|asthma|ulcer|medical condition/;
/**
 * A wrong word about an allergy can put someone in hospital, and the model does guess. So until the owner has written
 * about that very thing, the model is not asked: the buyer gets a fixed line, and the owner gets the question.
 */
export function healthUnknown(v: View): boolean {
  const recent = lately(v);
  const last = recent.at(-1) ?? '';
  const asked = recent.join(' ');
  if (!HEALTH.test(last) && !(HEALTH.test(asked) && /\b(eat|chop|drink|take|safe|sure|has|have|contain|inside|in it|what about)\b/.test(last))) return false;
  const about = [...asked.matchAll(/(?:allerg\w*|reacts?|reaction|intoleran\w*) (?:to |of |for )?(?:the |any )?([a-z]+)/g)].map((m) => m[1].replace(/s$/, ''));
  const known = [...v.items.map((i) => `${i.name} ${i.about}`), ...v.lessons.map((l) => `${l.question} ${l.answer}`), ...v.talk.filter((m) => m.who === 'event').map((m) => m.body)].join(' ').toLowerCase();
  return !about.length || !about.every((w) => known.includes(w));
}
function healthAnswer(v: View): Answered {
  const again = v.asked.length > 0;
  const said = v.talk.filter((m) => m.who === 'buyer').at(-1)!.body.slice(0, 300);
  const lines = inPidgin(v.talk)
    ? ['We no wan guess for this kind matter. Abeg hold on first, we go message you here.', 'Make e no chop am yet. We go message you here once we sure.']
    : ['We don’t want to guess about that. Please hold off for now, and we will message you here with a proper answer.', 'Please hold off until we are sure. We will message you here.'];
  return { reply: lines[again ? 1 : 0], ask_owner: again ? null : `A buyer asked about their health: "${said}" What exactly is in it? Your answer goes to them.`, order: v.draft };
}

const plainWords = (s: string) => s.toLowerCase().replace(/[^a-z0-9₦]+/g, ' ').trim().split(' ');
/** Models sometimes read their instructions out loud. Seven words in a row from them is no accident. Examples in quotes may be used. */
export function readsAloud(prompt: string, reply: string) {
  const rules = ` ${plainWords(prompt.split(/^(?:STOCK RIGHT NOW|SHOP s1)/m)[0].replace(/"[^"\n]*"/g, ' ')).join(' ')} `;
  const said = plainWords(reply);
  return said.some((_, i) => i + 7 <= said.length && rules.includes(` ${said.slice(i, i + 7).join(' ')} `));
}

/** Things buyers often ask, that the model likes to make up when the shop has not said. */
const OFTEN_MADE_UP: [asks: RegExp, told: RegExp][] = [
  [/\b(original|genuine|authentic|fake)\b(?! price)/i, /\b(original|genuine|authentic|fake|copy)\b/i],
  [/\b(cutlery|spoons?|forks?)\b/i, /\b(cutlery|cutleries|spoons?|forks?)\b/i],
  [/\b(can|could|may|do|if|will|fit)\b.*\b(return|bring) (it|them|am|the|this)\b|\breturn policy\b/i, /\b(returns?|returned|exchange|bring (it|them) back)\b/i],
];
/** Whether the latest message asks something that neither the shop nor the stock list answers. */
function notTold(v: View) {
  const last = v.talk.at(-1);
  if (last?.who !== 'buyer') return false;
  const known = [...v.items.map((i) => `${i.name} ${i.about}`), ...v.lessons.map((l) => `${l.question} ${l.answer}`), ...v.talk.filter((m) => m.who === 'event' || m.who === 'owner').map((m) => m.body)].join('\n');
  return OFTEN_MADE_UP.some(([asks, told]) => asks.test(last.body) && !told.test(known) && !v.asked.some((q) => told.test(q)));
}

/** Orders a refund can be asked for. */
export const REFUNDABLE: OrderStatus[] = ['paid', 'packed', 'on_the_way', 'delivered'];
const isPaid = (o: { status: OrderStatus }) => COUNTED.includes(o.status);
const goods = (lines: { name?: string; size?: string; quantity?: number }[]) => lines.map((l) => `${l.name}/${l.size}/${l.quantity}`).sort().join();
/** Whether a draft holds exactly the goods of an order. */
export const sameGoods = (v: View, o: Draft, order: View['orders'][number]) =>
  goods(list(o.items).map((l) => ({ name: byCode(v, l.id)?.name, size: l.option || 'one', quantity: l.qty }))) === goods(order.lines);
/** The order a payment was sent for, when the buyer now wants other goods. Its payment has to go. */
export const changedOrder = (v: View, o?: Draft | null) =>
  o && list(o.items).length && list(o.items).every((l) => byCode(v, l?.id)) ? v.orders.find((x) => x.status === 'waiting' && !sameGoods(v, o, x)) : undefined;

/** The same goods as an order that is already paid, when the buyer has not asked for more. */
function paysAgain(v: View, o: Draft) {
  if (!v.orders.some((p) => isPaid(p) && sameGoods(v, o, p))) return false;
  const since = v.talk.slice(v.talk.findLastIndex((m) => m.who === 'event') + 1).filter((m) => m.who === 'buyer').map((m) => m.body).join(' ');
  return !/\b(another|again|more|same|extra|second|order|buy|want|need|add)\b/i.test(since);
}

/** A paid order whose goods are all in the new one too: "the earbuds too" is a new order for earbuds, not for everything again. */
function paidInside(v: View, o: Draft) {
  if (/\b(again|another|more|extra)\b/i.test(lately(v).at(-1) ?? '')) return;
  const has = (name: string, size: string, n: number) => list(o.items).some((l) => byCode(v, l?.id)?.name === name && (l.option || 'one') === size && l.qty >= n);
  return v.orders.find((p) => isPaid(p) && p.lines.every((l) => has(l.name, l.size, l.quantity)) && !sameGoods(v, o, p));
}

const LETTERS: Record<string, RegExp> = { s: /\bsmall\b/i, m: /\b(medium|mid)\b/i, l: /\blarge\b/i, xl: /\b(extra|x)[- ]?large\b/i, xxl: /\b(2xl|double x|xx[- ]?large)\b/i };
/** Whether a size is said in a message: "size43" and "128 gb" are, but the 43 in a phone number is not. */
function names(body: string, size: string) {
  const text = body.toLowerCase();
  const plain = size.toLowerCase().trim();
  const number = /^\d+(\.\d+)?/.exec(plain)?.[0];
  if (number) return new RegExp(`(?<![\\d.])${number.replace('.', '\\.')}(?![\\d]|\\.\\d)`).test(text);
  return LETTERS[plain]?.test(text) || ` ${text.replace(/[^\p{L}\p{N}]+/gu, ' ')} `.includes(` ${plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `);
}
const sizeKnown = (v: View, name: string, size: string) =>
  v.talk.some((m) => m.who !== 'event' && names(m.body, size)) || v.orders.some((o) => o.lines.some((l) => l.name === name && l.size === size));

const SEVERAL = /\b(two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|both|each|couple|pairs|dozen|another|again|more|extra|plus|all|add)\b/i;
/** Whether anybody spoke of more than one. The 3 of "3 Allen Avenue", a size, a price and a phone number do not count. */
function wantsSeveral(v: View, o: Draft) {
  const flat = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const address = flat(String(o.address ?? ''));
  const sizes = v.items.flatMap((i) => i.sizes.map((s) => /^\d+/.exec(s.size)?.[0]));
  return v.talk.filter((m) => m.who === 'buyer' || (m.who === 'agent' && m.body.includes('?'))).some((m) => {
    if (SEVERAL.test(m.body)) return true;
    const words = flat(m.body).trim().split(' ');
    return words.some((w, i) => /^\d{1,2}$/.test(w) && Number(w) > 1 && !sizes.includes(w)
      && !address.includes(` ${[w, words[i + 1]].filter(Boolean).join(' ')} `) && !/^(number|no|house|flat|block|plot)$/.test(words[i - 1] ?? ''));
  });
}
const PICKS_UP = /\b(pick\w*|collect\w*|come (and |to )?(get|take|carry|your|the)|carry am|self)\b/i;
const justPaid = (v: View) => v.talk.at(-1)?.who === 'event' && v.talk.at(-1)!.body.startsWith('Bachs confirmed');

/** A price in the message that does not fit this order, such as another total. */
function wrongPrice(v: View, o: Draft, reply: string) {
  const total = totalOf(v, o);
  const plain = reply.replace(/(?:\+?234|0)[\d\s]{9,13}/g, '');
  // With the payment charge it is another right figure: the one under the message.
  const charges = deliveryPrices(v);
  const goodsTotal = total - deliveryOf(v, o);
  const parts = [total, toTransfer(total), goodsTotal, ...charges, ...list(o.items).flatMap((l) => [l.unit_price, l.unit_price * l.qty, byCode(v, l.id)?.price ?? 0])];
  const totals = sentences(plain).filter((x) => /\b(total|in all|everything|altogether|deliver\w*)\b/i.test(x) && pricesIn(x).length > 0 && !pricesIn(x).some((p) => p === total || p === toTransfer(total))
    // "₦20,000 and ₦2,500 for delivery" names the two parts, which is fine.
    && !(pricesIn(x).some((p) => charges.includes(p)) && pricesIn(x).every((p) => parts.includes(p)))).flatMap(pricesIn);
  return totals.find((n) => !charges.includes(n)) ?? pricesIn(plain).find((n) => !parts.includes(n));
}
/** The order under the message has the right total. If the model gets it wrong twice, leaving its sentence out beats leaving the buyer waiting. */
function dropWrong(v: View, out: Answered): Answered {
  if (!out?.reply || !out.send_payment || !out.order) return out;
  const rest = sentences(out.reply).filter((x) => wrongPrice(v, out.order!, x) === undefined).join('').trim();
  return { ...out, reply: rest || (inPidgin(v.talk) ? 'E don set.' : 'All set.') };
}

/** What is wrong with an answer, in words the model can act on. Nothing goes to a buyer while this finds something. */
export function check(v: View, out: Answered): string[] {
  const bad: string[] = [];
  if (!out || typeof out.reply !== 'string' || !out.reply.trim()) return ['reply is empty'];
  if (out.reply.length > 1500) bad.push('reply is far too long');
  const paid = v.orders.some(isPaid);
  if (!paid && out.reply.split(/[.!?\n]/).some(claimsPaid)) bad.push('no payment has been confirmed by Bachs, so do not say that money has arrived');
  if (justPaid(v) && !out.reply.split(/[.!?\n]/).some((x) => claimsPaid(x) || /\b(have|got) your (payment|money)\b/i.test(x)))
    bad.push('Bachs has just confirmed their payment, so first tell them it came in and for which goods');

  if (notTold(v) && !out.ask_owner) bad.push('the shop has not told you the answer to that, so do not say yes or no; put the question in ask_owner, say what you do know, and that you will message them here about the rest');
  const back = v.orders.filter((o) => o.status === 'refunded').length > 0;
  if (!back && out.reply.split(/[.!?\n]/).some((x) => /\b(refunded|(sent|send|sending) (it|your money|the money|the cash) back|refund (is|has been|was) (done|approved|sent|on its way|processed)|(will|go) refund you|(process|start|issue|arrange|do|make|processing|issuing|arranging|sending|handling) (your|the|a) refund)\b/i.test(x) && !/\b(not|never|no|once|when|if|until|cannot)\b|n['’]t\b/i.test(x)))
    bad.push('no refund has been decided, so do not promise one or say it is done; say that we have the request and will message them here');
  if (!v.orders.some((o) => ['packed', 'on_the_way', 'delivered', 'refund_asked', 'refunded'].includes(o.status)) && out.reply.split(/[.!?\n]/).some((x) => /\b(packed|on (its|the) way|dispatched|shipped|(rider|courier) (has|don)|left the shop)\b/i.test(x) && !/\b(not|never|once|when|(will|to) (be|get)|go (be|pack|dispatch|ship|leave|send|carry)|soon|as soon|after|before|if|until|getting|being)\b|n['’]t\b/i.test(x)))
    bad.push('no order of theirs is packed or on its way yet, so do not say so; say that it is being prepared');
  if (out.refund) {
    const o = v.orders.find((x) => x.number === Number(out.refund!.order));
    if (!o || !REFUNDABLE.includes(o.status)) bad.push(o ? `order ${o.number} is ${o.status === 'waiting' ? 'not paid' : 'already being looked at or refunded'}, so set refund to null` : 'refund needs the number of one of their own orders');
    else if (!out.refund.reason?.trim()) bad.push('refund needs a reason; ask what is wrong first');
  }

  if (out.change_size) {
    const c = out.change_size;
    const o = v.orders.find((x) => x.number === Number(c.order));
    const item = byCode(v, c.id);
    const line = o?.lines.find((l) => l.name === item?.name && l.size === c.from);
    const left = item?.sizes.find((s) => s.size === c.to)?.left;
    if (!item || !line) bad.push('change_size needs the number of one of their paid orders, and the item and size that are in it now');
    else if (o!.status !== 'paid') bad.push(o!.status === 'waiting' ? 'that order is not paid yet, so set change_size to null, put the new size in order and send a new payment' : 'that order is packed already, so its size cannot be changed; set change_size to null and say so');
    else if (left === undefined) bad.push(`${item.name} comes in: ${item.sizes.map((s) => s.size).join(', ')}`);
    else if (c.to === c.from || o!.lines.some((l) => l.name === item.name && l.size === c.to)) bad.push(`size ${c.to} is in that order already, so set change_size to null`);
    else if (left < line.quantity) bad.push(`${item.name} ${c.to} has only ${left} left, so set change_size to null and offer what is there`);
  }

  if (lately(v).some((m) => HEALTH.test(m)) && /\bsafe(ly)?\b|\bcan (eat|enjoy|have)\b/i.test(out.reply)) bad.push('do not promise that anything is safe for someone with a health problem; say what is in it and what is not, as the shop facts put it');

  for (const h of list(out.haggling)) {
    const item = byCode(v, h?.id);
    if (!item) { bad.push(`unknown item ${h?.id}`); continue; }
    const low = canGoTo(item, roundOf(v, item).round);
    const last = lately(v).at(-1) ?? '';
    // "27k for all" of three is ₦9,000 each.
    const many = [...list(out.order?.items), ...list(v.draft?.items)].find((l) => l?.id === h.id && l.qty > 1)?.qty ?? 1;
    const whole = many > 1 ? offerIn(last, item.price * many) : null;
    const offer = offerIn(last, item.price) ?? (whole === null ? null : Math.floor(whole / many));
    if (offer !== null && offer >= low && Number(h.price) < offer) bad.push(`the buyer offered ${naira(offer)} for ${item.name} themselves, so take ${naira(offer)}`);
    if (!(Number(h.price) >= low)) bad.push(`${item.name} cannot go below ${naira(low)} in this message`);
  }

  bad.push(...checkMoments(v, out));
  if (!out.send_payment) return bad;
  const o = out.order;
  if (!o || !list(o.items).length) return [...bad, 'send_payment needs a full order'];
  if (paysAgain(v, o)) return [...bad, 'they have already paid for exactly this, so set send_payment to false and order to null; never ask for the same money twice'];
  const paidFor = paidInside(v, o);
  if (paidFor) return [...bad, `order ${paidFor.number} is paid already, so leave its goods out; order holds only what they want on top of it`];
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
    else if (size !== 'one' && !sizeKnown(v, item.name, size)) bad.push(`nobody has said size ${size} of ${item.name} in this chat, so do not guess it; ask which size, and leave send_payment false`);
    else if (left < (wanted[key] = l.qty)) bad.push(`${item.name} ${size === 'one' ? '' : size} has only ${left} left`);
    const h = roundOf(v, item);
    const low = Math.min(canGoTo(item, h.round), h.said ?? Infinity);
    if (!Number.isInteger(l.unit_price) || l.unit_price < Math.max(low, item.lowest)) bad.push(`${item.name} cannot be sold at ${naira(Number(l.unit_price) || 0)}; not below ${naira(low)}`);
    else if (l.unit_price > item.price) bad.push(`${item.name} costs ${naira(item.price)}, not more`);
  }
  if (v.checkout) {
    const off = wrongPrice(v, o, out.reply);
    if (off !== undefined) bad.push(`you say ${naira(off)}, but the goods come to ${naira(totalOf(v, o) - deliveryOf(v, o))}; delivery is added on the checkout page, so give only the price of the goods`);
    if (!v.areas.length && !pickupsOf(v).length) bad.push('this shop has not said where it delivers yet; ask the owner with ask_owner');
    return bad;
  }
  const pickups = pickupsOf(v).map((p) => p.area);
  const collects = pickups.includes(o.area ?? '');
  const areas = [...v.areas.map((a) => a.area), ...pickups];
  if (!areas.includes(o.area ?? '')) bad.push(areas.length ? `area must be exactly one of: ${areas.join(' | ')}${v.shop.ask_new_areas ? '; if they want it somewhere else, put that place in price_for and leave send_payment false' : ''}` : 'this shop has not said where it delivers yet; ask the owner with ask_owner');
  else if (!o.address && !collects) bad.push('address is missing');
  // Many shops deliver to the very place they are in, so the model mixes the two up.
  else if (collects && !v.talk.some((m) => PICKS_UP.test(m.body) && (m.who === 'buyer' || (m.who === 'agent' && m.body.includes('?'))))) bad.push('the buyer has not said that they will pick it up; use the delivery area that fits their address, or ask');
  const total = totalOf(v, o);
  const wrong = wrongPrice(v, o, out.reply);
  if (wrong !== undefined) bad.push(`you say ${naira(wrong)}, but this order comes to ${naira(total)} (area: ${o.area}); make the two agree`);
  if (String(o.phone ?? '').replace(/\D/g, '').length < 10) bad.push('a full phone number is missing');
  return bad;
}

const PIDGIN = /\b(wetin|dey|una|wey|oya|abeg|sabi|wahala|wan|dem|don(?!['’])|how far|e go|e get|make (?:e|i|we|una)|na (?:so|wetin|how)|no be|fit do|go fit|neva|sef|(?:i|e|we|dem) no|(?:want|see|buy|pay|wear|send|take|get|carry|bring|like|chop) am)\b/gi;
const markers = (s: string) => s.match(PIDGIN)?.length ?? 0;
/**
 * Whether to answer in Pidgin. Decided here, because the model slips into it unasked.
 * A sentence with English little words in it turns it back. One stray word in an English sentence is not Pidgin. A size, a price or an address keeps the language of the chat.
 */
export function inPidgin(talk: { who: string; body: string }[]) {
  let pidgin = false;
  for (const { body } of talk.filter((m) => m.who === 'buyer')) {
    const words = body.trim().split(/\s+/).length;
    const found = markers(body);
    if (found >= 2 || (found === 1 && words <= 4)) pidgin = true;
    else if (words >= 4 && !/\d/.test(body) && /\b(the|is|are|do|does|have|has|would|could|can|please|it|this|that|my|your)\b/i.test(body)) pidgin = false;
  }
  return pidgin;
}

/** Slips that do no harm, but cost sales or sound like a machine. The model gets one chance to fix them. */
export function sellsBadly(v: View, out: Answered): string[] {
  const bad: string[] = [];
  const open = v.orders.some((o) => o.status === 'waiting') && !changedOrder(v, out.order);
  const paid = v.orders.some(isPaid);
  if (/\b(last|final|lowest|best) (price|offer|figure)\b|\bprice is final\b/i.test(out.reply) && list(out.haggling).some((h) => Number(h.price) > (byCode(v, h.id)?.lowest ?? 0))) bad.push('that is not your last price, so do not call it the last, final or best price');
  if (ASKS_TO_SEND.test(out.reply)) {
    const missing = check(v, { ...out, send_payment: true });
    bad.push(`do not ask whether to send payment; if everything needed is known, fill in order, set send_payment to true ${missing.length ? `. Not right in order yet: ${missing.join('; ')}` : ''}`);
  }
  if (/\bfull name\b/i.test(out.reply)) bad.push('do not ask for a full name; any name is enough, and a name is not needed to send payment');
  // The goods, the delivery and the total stand under a message with a payment, so its own words need no price.
  if (!(out.send_payment && out.order && !open)) {
    if (!open && !paid && /\b(button|card|link)\b/i.test(out.reply) && /\bpay/i.test(out.reply)) bad.push('it talks about a way to pay, but none has been sent; set send_payment to true if everything is known, or ask for what is missing');
    const bought = out.order && v.orders.some((o) => isPaid(o) && sameGoods(v, out.order!, o));
    if (!open && !bought && out.order && !check(v, { ...out, send_payment: true }).length) bad.push('everything needed is known, so set send_payment to true now, instead of asking again; if they asked something, answer that too');
  }
  if (!out.refund && /\b(refund|money back|return my money|my money)\b/i.test(lately(v).at(-1) ?? '') && v.orders.some((o) => o.status !== 'paid' && REFUNDABLE.includes(o.status))) bad.push('if they are asking for the money of a paid order back and have said why, fill in refund; if they have not said why, ask');
  if (!out.refund && /\bcancel\b/i.test(lately(v).at(-1) ?? '') && v.orders.some((o) => REFUNDABLE.includes(o.status))) bad.push('if they want to cancel a paid order, fill in refund with their reason and say that we have the request; do not make up a rule about cancelling');
  if (!v.orders.length && /\b(i|we) (have |don |already )*ordered\b|\bmy (order|package|delivery)\b/i.test(v.talk.at(-1)?.body ?? '') && !/\b(name|number)\b/i.test(out.reply)) bad.push('they speak of an order, but none shows in this chat; be sorry, say that, and ask which name or phone number it was made with');
  const questions = (s: string) => (s.match(/[^.!?\n]+\?/g) ?? []).map((q) => q.trim().toLowerCase());
  const before = v.talk.filter((m) => m.who === 'agent').slice(-2).flatMap((m) => questions(m.body));
  if (questions(out.reply).some((q) => before.includes(q))) bad.push('it asks the same question again in the same words; answer what they said, and leave that question out for now');
  return bad;
}

/** The same, for how it sounds. */
export function soundsWrong(out: Answered, pidgin = false) {
  const text = String(out?.reply ?? '');
  const bad: string[] = [];
  if ((text.match(/\?/g) ?? []).length > 1) bad.push('it asks more than one question; ask only the first one that matters and stop');
  if (/\b(the owner|my boss|our boss|the manager|my manager)\b/i.test(text)) bad.push('it mentions the owner or a boss; speak as the shop itself');
  if (out?.ask_owner && !/\b(message|text|tell|write|reply|update) (you|una)\b|\b(get back to|let) you\b/i.test(text)) bad.push('you put this in ask_owner because you do not know it, so do not answer it with yes or no; say what you do know, and that you will message them here about the rest');
  if (/\b(let me|we(['’]ll| will| go)|let us) (find out|check|confirm|ask)\b/i.test(text)) bad.push('it says you will find out or check; say what you do know, and that you will message them here about the rest');
  if (/\b(ask|check|confirm)(ing)?\b[^.?!]{0,40}\b(owner|boss|manager|team|kitchen|staff|chef)\b/i.test(text)) bad.push('do not say you are asking or checking with anybody; you are the shop');
  if (/\bchecking (our|the|my) (system|account|bank)/i.test(text)) bad.push('do not say you are checking a system or an account; say the money has not come in, and that the button under your message is the way to pay');
  if (/\b(thousand|hundred) naira\b/i.test(text)) bad.push('write prices in figures, like ₦18,000 or 18k, not in words');
  if (!pidgin && (markers(text) || /\bna ₦/i.test(text))) bad.push('it has Pidgin in it, but this buyer writes English; write plain English');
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

const ASKS_TO_SEND = /\b(shall|should|can|may) (we|i) send\b[^.?!]*\bpay/i;
/** "Shall we send payment?" with a complete order: the model asks even when told not to, and then no payment comes. So send it. */
export function sendsIt(v: View, out: Answered): Answered {
  if (!out?.reply || out.send_payment || !ASKS_TO_SEND.test(out.reply)) return out;
  const known = Object.fromEntries(Object.entries(out.order ?? {}).filter(([, x]) => x && (!Array.isArray(x) || x.length)));
  const full = tidy(v, { ...out, order: { ...v.draft, ...known }, send_payment: true });
  if (!full.send_payment || check(v, full).length) return out;
  const rest = (out.reply.match(/[^.!?]+(?:[.!?]+(?=\s|$)|[.!?](?=\S)|$)/g) ?? []).filter((s) => !ASKS_TO_SEND.test(s)).join('').trim();
  return { ...full, reply: rest || (inPidgin(v.talk) ? 'E don set.' : 'All set.') };
}

export type Ask = (prompt: string) => Promise<Answered>;
/** One answer: ask, check, let the model correct itself once, and otherwise say something safe. */
export async function think(v: View, prompt: string, ask: Ask): Promise<Answered> {
  const problems = (out: Answered) => [...check(v, out), ...(readsAloud(prompt, String(out?.reply ?? '')) ? ['it repeats your instructions; write only what the shop would say to the buyer'] : [])];
  if (healthUnknown(v)) return healthAnswer(v);
  const first = sendsIt(v, tidy(v, await ask(prompt)));
  const wrong = problems(first);
  const bad = [...wrong, ...(first?.reply ? [...sellsBadly(v, first), ...soundsWrong(first, inPidgin(v.talk))] : [])];
  if (!bad.length) return saysOnce(v, first);
  const second = dropWrong(v, sendsIt(v, tidy(v, await ask(`${prompt}\n\nYour last answer was ${JSON.stringify(first)}\nIt cannot be used: ${bad.join('; ')}. Write a new answer that fixes this and keeps the rest. The buyer never saw the last one.`))));
  if (!problems(second).length) return saysOnce(v, second);
  // Rewording can lose the question for the owner.
  const both = second && { ...second, ask_owner: second.ask_owner || first?.ask_owner };
  if (!problems(both).length) return saysOnce(v, both);
  if (!wrong.length) return saysOnce(v, first); // only its wording was off
  // Nobody who has just paid may read "one moment".
  if (justPaid(v)) return { reply: inPidgin(v.talk) ? 'Your money don enter, thank you! We go message you here about the rest.' : 'We have your payment, thank you! We will message you here about the rest.' };
  const said = v.talk.filter((m) => m.who === 'buyer').at(-1)?.body.slice(0, 300) ?? '';
  return {
    reply: 'One moment, let me sort this out for you. I will message you here.',
    receive: second?.receive?.now ? second.receive : null,
    ask_owner: `A buyer wrote: "${said}" I was not sure what to answer. What should I tell them?`,
  };
}
