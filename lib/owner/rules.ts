import type { Area, ItemRow, Lesson, OrderRow, ShopRow } from '@/lib/shop-data';
import { readsAloud } from '@/lib/agent/rules';
import { naira } from '@/lib/money';

export type Desk = {
  key: string; shop: ShopRow; items: ItemRow[]; areas: Area[]; lessons: Lesson[]; orders: OrderRow[];
  sums: { sold: number; orders: number; yours: number };
};
export type OwnerView = { shops: Desk[]; talk: { who: 'owner' | 'ahia'; body: string }[] };

export const REPORT_HOURS = [18, 19, 20, 21, 22, 23];
export const TYPES = ['price', 'lowest', 'stock', 'add_item', 'remove_item', 'answer', 'fact', 'area', 'remove_area', 'hold', 'open', 'order', 'refund', 'no_refund', 'cancel'] as const;
/** One thing the owner wants changed. The model proposes it; the code does the sums, checks it and does it. */
export type Change = {
  type: (typeof TYPES)[number]; shop?: string; id?: string; size?: string; how?: 'set' | 'add' | 'percent'; number?: number;
  name?: string; about?: string; price?: number; lowest?: number; sizes?: { size: string; left: number }[];
  question?: string; text?: string; takes?: string; on?: boolean; to?: 'packed' | 'on_the_way' | 'delivered';
};
export type OwnerAnswer = { reply: string; changes?: Change[]; report?: 'today' | 'week' | null };

export const code = (x: { id: string }) => x.id.slice(0, 8);
const list = <T,>(x: T[] | null | undefined): T[] => (Array.isArray(x) ? x : []);
export const totalOf = (o: OrderRow) => o.goods_total + o.delivery;
export const sized = (i: ItemRow) => !(i.sizes.length === 1 && i.sizes[0].size === 'one');

/** Finds what a change is about, in whichever shop it is. */
export function find(v: OwnerView, c: Change) {
  const has = (x: { id: string }) => Boolean(c.id) && code(x) === c.id;
  const desk = v.shops.find((d) => d.items.some(has) || d.orders.some(has) || d.lessons.some(has) || d.areas.some(has))
    ?? v.shops.find((d) => d.key === c.shop) ?? (v.shops.length === 1 ? v.shops[0] : undefined);
  const item = desk?.items.find(has);
  const wanted = String(c.size ?? '').trim().toLowerCase();
  const size = item && (sized(item) ? item.sizes.find((s) => s.size.toLowerCase() === wanted)?.size : 'one');
  return { desk, item, size, order: desk?.orders.find(has), lesson: desk?.lessons.find(has), area: desk?.areas.find(has) };
}

/** An empty price comes back from the model as 0 or null, and both mean that the owner named none. A delivery charge of 0 is real, so this is never for charges. */
export const priceOf = (n?: number | null) => (typeof n === 'number' && n > 0 ? n : undefined);

export function newPrice(old: number, c: Change) {
  const n = Number(c.number);
  if (c.how === 'percent') return Math.round((old * (1 + n / 100)) / 50) * 50;
  return c.how === 'add' ? old + n : n;
}

const WORDS: Record<string, number> = {
  free: 0, no: 0, none: 0, finished: 0, finish: 0, out: 0, a: 1, an: 1, another: 1, one: 1, once: 1, last: 1, two: 2, both: 2, couple: 2, pair: 1, three: 3, four: 4, five: 5, six: 6,
  half: 50, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
};
/** Every number the owner has written lately. A price or a count that is not here was made up. */
export function numbersIn(text: string) {
  const found = new Set<number>();
  const plain = text.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1');
  for (const m of plain.matchAll(/(\d+(?:\.\d+)?)\s*(k|m)?(?![a-z0-9])/g)) found.add(Math.round(Number(m[1]) * (m[2] === 'k' ? 1000 : m[2] === 'm' ? 1_000_000 : 1) * 100) / 100);
  for (const w of plain.match(/[a-z]+/g) ?? []) if (w in WORDS) found.add(WORDS[w]);
  return found;
}
/**
 * What the owner is saying now: their messages since the last answer, and what came before if that answer was a question.
 * Older figures do not count, or "up by 500" would be done again after the next message. "The same for the soup" may look back.
 */
function said(v: OwnerView) {
  const now: string[] = [];
  for (const m of [...v.talk].reverse()) {
    if (m.who === 'owner') now.push(m.body);
    else if (now.length && !m.body.includes('?')) break;
  }
  if (/\b(same|too|also|as well)\b/i.test(now[0] ?? '')) return v.talk.filter((m) => m.who === 'owner').slice(-8).map((m) => m.body).join('\n');
  return now.join('\n');
}

const DOWN = /\b(off|reduce[ds]?|cut|discount|drop(ped)?|less|lower|minus|remove|comot|down|cheaper)\b/i;
const UP = /\b(add(ed)?|increase[ds]?|raise[ds]?|more|up|extra|plus|higher|top)\b/i;
const WENT = /\b(sold|sell|sells|spoil(ed|t)?|damaged?|lost|stolen|gave|gone|returned to supplier|took|bought from us|minus|less)\b/i;
const CAME = /\b(came|come|comes|new|received?|got|get|bought|added?|more|restock(ed)?|supplied|supply|returned|extra|plus|arrived?)\b/i;
/** Models mix up "10% off" and "10% more". The owner's own words decide which way a number goes. */
function wrongWay(v: OwnerView, c: Change): string {
  const words = said(v);
  const [less, more] = c.type === 'stock' ? [WENT, CAME] : [DOWN, UP];
  const [down, up] = [less.test(words), more.test(words)];
  const n = Number(c.number);
  if (c.how === 'set' || !c.how) {
    if (c.type === 'stock' && n > 0 && down && !up && !/\b(left|remain(s|ing)?|now|have|get|only|still)\b/i.test(words)) return `the owner said that ${n} went out, not that ${n} are left; use how "add" with minus ${n}`;
    return '';
  }
  if (!down && !up) return 'the owner gave the new figure, not a difference, so use how "set"';
  if (down && !up && n > 0) return `the owner wants it to go down, so number must be minus ${n}`;
  return up && !down && n < 0 ? `the owner wants it to go up, so number must be ${-n}` : '';
}

/** "Yes", said to a question that moves money or removes something. "Ok" is not clear enough. */
export const saysYes = (text: string) =>
  text.trim().split(/\s+/).length <= 7 && /^(yes|yeah|yea|yep|yh|confirm(ed)?|go ahead|do it|send it|refund (it|them|him|her)|oya)\b/i.test(text.trim())
  && !/\b(no|not|don|don['’]?t|wait|but|only|except|instead|stop|hold)\b|\d/i.test(text);

/** Changes that need a second yes: money going out, things going away, and prices that look like a slip of the finger. */
export function needsYes(v: OwnerView, c: Change) {
  if (c.type === 'refund' || c.type === 'remove_item') return true;
  const { item } = find(v, c);
  return (c.type === 'price' && item ? newPrice(item.price, c) < item.price / 2 : false) || (c.type === 'lowest' && item ? newPrice(item.lowest, c) < item.lowest / 2 : false);
}

/** What is wrong with a change. `trusted` is for changes the owner has just said yes to. */
export function checkChange(v: OwnerView, c: Change, trusted = false, together: Change[] = []): string {
  const { desk, item, size, order, lesson, area } = find(v, c);
  const numbers = numbersIn(said(v));
  const heard = (n: unknown) => trusted || numbers.has(Math.abs(Number(n))) || numbers.has(Math.abs(Number(n)) / 1000);
  const count = (n: unknown) => Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 99_999;
  const money = (n: unknown) => Number.isInteger(n) && Number(n) > 0 && Number(n) <= 50_000_000;
  if (!TYPES.includes(c?.type)) return `unknown change ${c?.type}`;
  if (!desk) return 'say which shop, or ask the owner which one';
  switch (c.type) {
    case 'price': case 'lowest': {
      if (!item) return `there is no item ${c.id}`;
      if (c.number === undefined) return 'put the new figure in number';
      if (!heard(c.number)) return `the owner did not write ${c.number} now, so do not change this price; do only what their latest message asks, or ask for the new figure`;
      const way = trusted ? '' : wrongWay(v, c);
      if (way) return way;
      const to = newPrice(c.type === 'price' ? item.price : item.lowest, c);
      if (!money(to)) return 'a price must be a whole number above 0';
      const other = together.find((x) => x.type === 'price' && x.id === c.id);
      const price = other ? newPrice(item.price, other) : item.price;
      return c.type === 'lowest' && to > price ? `the lowest price cannot be more than the price, ${naira(price)}` : '';
    }
    case 'stock': {
      if (!item) return `there is no item ${c.id}`;
      const fresh = c.how !== 'add' && sized(item) && Boolean(c.size?.trim());
      if (!size && !fresh) return `${item.name} has sizes (${item.sizes.map((s) => s.size).join(', ')}); ask which one if the owner did not say`;
      if (!heard(c.number)) return `the owner did not write ${c.number}; use the number they wrote, or ask`;
      const way = trusted ? '' : wrongWay(v, c);
      if (way) return way;
      const left = item.sizes.find((s) => s.size === size)?.left ?? 0;
      if (c.how === 'add' ? !Number.isInteger(c.number) || left + Number(c.number) > 99_999 : !count(c.number)) return 'a count must be a whole number, 0 or more';
      return c.how === 'add' && left + Number(c.number) < 0 ? `only ${left} are written down for ${item.name}; tell the owner that and ask how many are left` : '';
    }
    case 'add_item': {
      const lowest = priceOf(c.lowest);
      if (!c.name?.trim() || !money(c.price) || !list(c.sizes).length) return 'a new item needs a name, a price and how many there are; ask for what is missing';
      if (desk.items.some((i) => i.name.toLowerCase() === c.name!.trim().toLowerCase())) return `${c.name} is already in the shop; change that one`;
      if (!heard(c.price) || (lowest !== undefined && !heard(lowest))) return 'the owner did not write that price; ask for it';
      if (lowest !== undefined && (!money(lowest) || lowest > c.price!)) return 'the lowest price cannot be more than the price';
      return list(c.sizes).every((s) => count(s?.left) && heard(s.left)) ? '' : 'ask how many there are; the owner did not say';
    }
    case 'remove_item': return item ? '' : `there is no item ${c.id}`;
    case 'answer': return !lesson || lesson.answer ? `there is no waiting question ${c.id}` : c.text?.trim() ? '' : 'an answer needs text';
    case 'fact': return c.text?.trim() && c.question?.trim() ? '' : 'a fact needs the question a buyer would ask, and the text of the answer';
    case 'area':
      if (!area && !c.name?.trim()) return 'an area needs a name';
      // "Free delivery to Yaba" must not turn "Yaba, Surulere, Ikeja" into Yaba alone.
      if (area && area.area.includes(',') && c.name && c.name !== area.area && area.area.toLowerCase().includes(c.name.trim().toLowerCase())) return `${area.area} is one area with one charge; for ${c.name} alone, add a new area: leave id empty, and give shop, name and number`;
      if (priceOf(c.lowest) !== undefined) {
        if (!heard(c.lowest)) return 'the owner did not write that lowest price; leave it out or ask';
        if (c.lowest! > (c.number ?? area?.charge ?? 0)) return 'the lowest the rider takes cannot be more than the charge';
      }
      if (!area || c.number !== undefined) return count(c.number) && heard(c.number) ? '' : 'the owner did not write that charge; ask for it';
      if (priceOf(c.lowest) === undefined && /\d{3}|\dk\b/i.test(v.talk.findLast((m) => m.who === 'owner')?.body ?? '') && !trusted) return 'the owner wrote a figure, so put the new charge in number';
      return priceOf(c.lowest) !== undefined || (c.takes && c.takes !== area.takes) || (c.name && c.name !== area.area) ? '' : 'this changes nothing about the area; put the new charge in number';
    case 'remove_area': return area ? '' : `there is no delivery area ${c.id}`;
    case 'hold': case 'open':
      if (typeof c.on !== 'boolean') return `${c.type} needs on, true or false`;
      return c.type === 'open' && c.on && desk.shop.stopped_at ? 'Ahia has stopped this shop, so it cannot be opened from here' : c.type === 'hold' && !c.on && desk.shop.ahia_holds_money ? 'Ahia holds the money in this shop for now, so it cannot be switched off' : '';
    case 'order':
      if (!order) return `there is no order ${c.id}`;
      if (!c.to || !['packed', 'on_the_way', 'delivered'].includes(c.to)) return 'an order can go to packed, on_the_way or delivered';
      if (order.status === 'waiting') return `order ${order.number} is not paid yet, so do not send it out`;
      return ['paid', 'packed', 'on_the_way'].indexOf(order.status) < 0 || ['paid', 'packed', 'on_the_way', 'delivered'].indexOf(c.to) <= ['paid', 'packed', 'on_the_way'].indexOf(order.status)
        ? `order ${order.number} is already ${order.status.replaceAll('_', ' ')}` : '';
    case 'refund':
      if (!order) return `there is no order ${c.id}`;
      if (order.status === 'waiting') return `order ${order.number} was never paid, so there is nothing to send back`;
      if (order.status === 'refunded') return `order ${order.number} is already refunded`;
      return order.test ? '' : 'real refunds are not switched on yet; tell the owner that';
    case 'no_refund': return order?.status === 'refund_asked' ? '' : 'nobody asked for a refund on that order';
    case 'cancel': return !order ? `there is no order ${c.id}` : order.status !== 'waiting' ? `order ${order.number} is paid, so it needs a refund, not a cancel` : typeof c.on === 'boolean' ? '' : 'cancel needs on: true if the goods are still there, false if they are gone';
  }
}

/** Models sometimes write the new price under "price" instead of "number". It is clear what they mean. */
export const tidyOwner = (out: OwnerAnswer): OwnerAnswer =>
  out && { ...out, changes: list(out.changes).map((c) => (c && ['price', 'lowest', 'area'].includes(c.type) && c.number === undefined ? { ...c, number: c.type === 'area' ? c.price ?? undefined : priceOf(c.price) ?? priceOf(c.lowest) } : c)) };

/** What is wrong with a whole answer, in words the model can act on. */
export function checkOwner(v: OwnerView, out: OwnerAnswer, prompt: string): string[] {
  if (!out || typeof out.reply !== 'string') return ['reply is missing'];
  const changes = list(out.changes);
  const bad = changes.map((c) => checkChange(v, c, false, changes)).filter(Boolean);
  if (changes.length > 40) bad.push('too many changes at once');
  if (!changes.length && !out.report && !out.reply.trim()) bad.push('reply is empty');
  if (!changes.length && /\b(done|(i(['’]ve| have)( now)?|is|are|been|now) (updated|changed|added|removed|saved|refunded|set|marked|closed|opened|reduced|increased)|updated|refunded)\b/i.test(out.reply) && !/\b(not|nothing|no|never|already|n['’]t)\b/i.test(out.reply))
    bad.push('it sounds as if something was changed, but changes is empty; put it in changes, or do not say so');
  // Money is counted by code. A figure that is not in front of the model was made up.
  const known = numbersIn(prompt);
  for (const m of out.reply.matchAll(/₦\s?([\d,]+(?:\.\d+)?)\s*(k|m)?/gi)) {
    const n = [...numbersIn(m[1] + (m[2] ?? ''))][0];
    if (n && !known.has(n)) bad.push(`${m[0].trim()} is not a figure you were given; use only the figures above`);
  }
  if (readsAloud(prompt, out.reply)) bad.push('it repeats your instructions; write only what you would say to the owner');
  if (/\*\*|^\s*#|reply with (a|the) number/im.test(out.reply)) bad.push('no bold, headings or menus');
  return bad;
}
