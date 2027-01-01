import { CHANCES, chancesLeft, deliveryLow, PLAN, planHelps, type BuyerArea, type Chances } from '@/lib/delivery';
import { naira } from '@/lib/money';
import { findArea, inPidgin, offerIn, type Answered, type Draft, type View } from './rules';

/**
 * The moments around a delivery: bargaining over it, whether the buyer can receive it now, and why somebody left.
 * As everywhere, the model reads and writes the words, and the code decides what they may do.
 */
export type Receive = { order: number; now: boolean; when?: string };
export const REASONS = ['price', 'delivery', 'trust', 'other'] as const;
export type Reason = (typeof REASONS)[number];

const lastOf = (v: View, who: 'buyer' | 'agent') => v.talk.filter((m) => m.who === who).at(-1)?.body ?? '';
const areaOf = (v: View, o?: Draft | null) => findArea(v, o?.area || v.draft?.area);
const chancesOf = (v: View): Chances => v.chances ?? { used: 0, extra: 0, plan: null };
const canMove = (a: BuyerArea, c: Chances) => a.lowest !== null && deliveryLow(a, c) < a.charge;

const ABOUT_DELIVERY = /\b(deliver\w*|rider|dispatch|transport|waybill|logistics|bike)\b/i;
const WANTS_LESS = /\b(last|less|lower|lesser|reduce|remove|cheap\w*|discount|much|high|expensive|cost(ly)?|free|abeg|better|come down|comot|drop|cut|dear|small|manage|final)\b/i;
/** Whether the buyer has just asked for a lower delivery price. Bargaining over the goods must never use up a chance. */
export function asksLess(v: View, a: BuyerArea) {
  const said = lastOf(v, 'buyer');
  return (ABOUT_DELIVERY.test(said) || ABOUT_DELIVERY.test(lastOf(v, 'agent'))) && (WANTS_LESS.test(said) || offerIn(said, a.charge) !== null);
}

const NOT_NOW = /\b(tomorrow|later|tonight|evening|morning|next|(mon|tues|wednes|thurs|fri|satur|sun)day|no|nope|not|never|neva|after|before|until|till|wait|hold|busy|travel\w*|cancel|but|by \d)\b|n['’]?t\b|\?/i;
const YES_NOW = /^(yes|yeah|yea|yep|yh|ye|sure|ok|okay|k|alright|fine|correct|oya|i dey|i am (home|around|here|in|ready)|i['’]?m (home|around|here|in|ready)|e dey|we dey|dey (around|house)|(am|i) (around|home|available)|available|send (it|am|him|the rider)|bring (it|am)|(he|she|they|somebody|someone)( is|['’]s| are| dey| will be)? (around|there|home|in))\b/i;
/** "Yes", "send am", "I dey house": clear enough to let the rider go without asking the model. */
export const saysReady = (text: string) => text.trim().split(/\s+/).length <= 9 && YES_NOW.test(text.trim()) && !NOT_NOW.test(text);

const WHY: [Reason, RegExp][] = [
  ['delivery', /\b(deliver\w*|rider|transport|waybill|shipping|logistics)\b/i],
  ['trust', /\b(trust|scam\w*|legit\w*|real|sure (of|about) (you|una)|fear|afraid|know (you|una)|fraud\w*|safe)\b/i],
  ['price', /\b(price|cost\w*|expensive|money|much|dear|budget|afford|cheaper)\b/i],
];

const PLAN_YES = /^(yes|yeah|yea|yep|yh|sure|ok|okay|oya|alright|i want|i go (buy|take|pay)|give me|send (it|am)|let['’]?s do)\b/i;

/** Takes out what cannot be meant, and reads the clearest answers from the buyer's own words, so those never hang on the model. */
export function tidyMoments(v: View, out: Answered): Answered {
  if (!out || typeof out !== 'object') return out;
  const said = lastOf(v, 'buyer');
  const a = areaOf(v, out.order);
  const c = chancesOf(v);

  let price = typeof out.delivery_price === 'number' ? out.delivery_price : null;
  if (!a || price === null || price >= a.charge || (price === 0 && (a.lowest ?? a.full) > 0)) price = null;

  const due = v.orders.find((o) => o.ready === 'asked' || o.ready === 'later');
  const asked = due && new RegExp(`\\b${due.number}\\b[^]*\\?`).test(lastOf(v, 'agent'));
  const receive = !due ? null : asked && saysReady(said) ? { order: due.number, now: true } : out.receive ? { order: due.number, now: Boolean(out.receive.now), when: String(out.receive.when ?? '').trim() || said } : null;

  const known = out.why_left && REASONS.includes(out.why_left.reason) ? out.why_left.reason : WHY.find(([, x]) => x.test(said))?.[0];
  const why_left = v.leaver && known ? { reason: known, said: said.slice(0, 300) } : null;

  // Only code says what more chances cost, and only to someone they can help.
  let more_chances = out.more_chances ?? null;
  if (c.plan === 'offered' && PLAN_YES.test(said.trim()) && !NOT_NOW.test(said) && /\?\s*$/.test(lastOf(v, 'agent')) && lastOf(v, 'agent').includes(naira(PLAN.price))) more_chances = 'yes';
  else if (more_chances === 'yes' && c.plan !== 'offered') more_chances = null;
  if (more_chances !== 'yes') more_chances = a && planHelps(a, c) && asksLess(v, a) && !v.leaver ? 'ask' : null;

  const place = String(out.price_for ?? '').trim().slice(0, 60);
  const price_for = place && v.shop.ask_new_areas && !findArea(v, place) && !v.asked.some((q) => q.toLowerCase().includes(place.toLowerCase())) ? place : null;
  return sayMoments(v, { ...out, delivery_price: more_chances ? null : price, receive, why_left, more_chances, price_for, ...(more_chances && { send_payment: false }) });
}

/** What we give on delivery without using up a chance: we were the ones who asked what was wrong. */
export const isFree = (v: View, out: Answered) => Boolean(v.leaver) && out.why_left?.reason === 'delivery';

export function checkMoments(v: View, out: Answered): string[] {
  const bad: string[] = [];
  const a = areaOf(v, out.order);
  const c = chancesOf(v);
  const said = lastOf(v, 'buyer');
  const price = out.delivery_price ?? null;
  if (a && price !== null) {
    const low = deliveryLow(a, c);
    const offer = offerIn(said, a.charge);
    if (!canMove(a, c)) bad.push(`delivery to ${a.area} stays at ${naira(a.charge)}, so set delivery_price to null and do not offer less`);
    else if (!isFree(v, out) && !chancesLeft(c)) bad.push(`they have used their ${CHANCES} delivery chances this month, so delivery stays at ${naira(a.charge)}; set delivery_price to null and say so kindly`);
    else if (!isFree(v, out) && !asksLess(v, a)) bad.push('they have not asked for a lower delivery price, so set delivery_price to null and do not offer one');
    else if (price < low) bad.push(`delivery to ${a.area} cannot go below ${naira(low)} in this message`);
    else if (offer !== null && offer >= low && price < offer) bad.push(`the buyer offered ${naira(offer)} for delivery themselves, so take ${naira(offer)}`);
  } else if (a) {
    // A lower figure in the words alone would be a promise that the payment then breaks.
    const goods = v.items.flatMap((i) => [i.price, i.lowest]);
    const told = (out.reply?.match(/[^.!?\n]+/g) ?? []).filter((s) => ABOUT_DELIVERY.test(s))
      .flatMap((s) => [...s.matchAll(/₦\s?([\d,]+)|\b(\d+(?:\.\d+)?)k\b/gi)].map((m) => (m[1] ? Number(m[1].replaceAll(',', '')) : Number(m[2]) * 1000)))
      .find((n) => n < a.charge && n > 0 && !goods.includes(n));
    if (told !== undefined) bad.push(canMove(a, c) && chancesLeft(c) && asksLess(v, a) ? `to give ${naira(told)} for delivery, put it in delivery_price, and not below ${naira(deliveryLow(a, c))}` : `delivery to ${a.area} is ${naira(a.charge)}, not ${naira(told)}`);
  }
  if (out.receive?.now && !saysReady(said) && NOT_NOW.test(said)) bad.push('they did not say that they can receive it now, so set receive.now to false and put their words about the time in when');
  const packed = v.orders.some((o) => o.status === 'packed') && !v.orders.some((o) => o.status === 'on_the_way' || o.status === 'delivered');
  if (packed && (out.reply ?? '').split(/[.!?\n]/).some((x) => /\b(on (its|the|his|her|their) way|(rider|courier) (has|don) (left|go|comot|leave))\b/i.test(x) && !/\b(not|never|once|when|will|soon|after|before|until|go (be|dey))\b|n['’]t\b/i.test(x))) bad.push('the rider has not left yet, so do not say that it is on its way; say that the rider will come');
  if (out.price_for && !/\b(message|text|tell|write|reply|update) (you|una)\b|\b(get back to|let) you\b/i.test(out.reply ?? '')) bad.push('the delivery price for that place is not known yet, so say that you will message them here with it');
  return bad;
}

/** Words that name a price are written here and never by the model. */
export function sayMoments(v: View, out: Answered): Answered {
  const pidgin = inPidgin(v.talk);
  const a = areaOf(v, out.order);
  if (out.more_chances === 'ask' && a) {
    return { ...out, reply: pidgin
      ? `You don use your ${CHANCES} delivery chances for this month, so delivery na ${naira(a.charge)}. ${naira(PLAN.price)} go give you ${PLAN.extra} more for ${PLAN.days} days, for any shop wey dey use Ahia. You want am?`
      : `You have used your ${CHANCES} delivery chances for this month, so delivery stays at ${naira(a.charge)}. ${naira(PLAN.price)} gives you ${PLAN.extra} more for ${PLAN.days} days, in any shop on Ahia. Do you want that?` };
  }
  if (out.more_chances === 'yes') return { ...out, send_payment: false, reply: pidgin ? `Oya. Pay ${naira(PLAN.price)} here, and your ${PLAN.extra} chances go start once e enter.` : `Here you go. Pay ${naira(PLAN.price)} here, and your ${PLAN.extra} chances start as soon as it comes in.` };
  return out;
}

/** One delivery area, as the model may know it. The least the rider takes is never in here. */
export function describeArea(v: View, a: BuyerArea) {
  const c = chancesOf(v);
  const price = `delivery ${naira(a.charge)}${a.charge < a.full ? ' (they bargained for this, and it stays theirs this month)' : ''}`;
  if (!canMove(a, c)) return `${price}, fixed, no discount`;
  const left = chancesLeft(c);
  if (!left) return `${price}. They have used their ${CHANCES} chances to bargain over delivery this month, so it stays there. If they ask for less, say so kindly in a few words${v.shop.pickup ? ' and mention pickup' : ''}`;
  const offer = asksLess(v, a) ? offerIn(lastOf(v, 'buyer'), a.charge) : null;
  const low = deliveryLow(a, c);
  return `${price}. If they ask for less delivery money in their latest message, you may go down to ${naira(low)} and no lower; put it in delivery_price${offer !== null && offer >= low ? `. ${naira(offer)} is good, so say yes to it` : ''}. That uses up one of the ${left} ${left === 1 ? 'chance' : 'chances'} they have left this month`;
}

/** The part of the instructions that only some chats need. */
export function momentLines(v: View): string {
  const lines: string[] = [];
  for (const o of v.orders) {
    if (o.ready === 'asked' || o.ready === 'later') lines.push(`- We asked whether order ${o.number} can be received now, because the rider waits for their yes. ${o.ready === 'later' ? 'They said not now. ' : ''}If their latest message answers that, fill in receive: now true only if it can be received right now, and otherwise now false with their words about the time in when. On a yes, thank them and say that the rider will come. On a no, say that it is fine and that we keep it for them. Never say that the rider has left.`);
  }
  if (v.leaver) {
    const held = v.shop.hold_money || v.shop.ahia_holds_money;
    lines.push(`- They went quiet before buying, and we asked what stopped them: the price, the delivery or trust in us. If their latest message answers that, fill in why_left and do something about it in the same message, warmly and with no speech.
  Price: give them the lower price that the stock list allows now, and put it in haggling. If it is fixed, say so and name something cheaper that we have.
  Delivery: give the lower delivery price that DELIVERY allows now, and put it in delivery_price. It uses up none of their chances.${v.shop.pickup ? ' If it cannot go lower, offer pickup.' : ''}
  Trust: say only what is true here: they pay into an account made for their order alone, and the order counts as paid only when Bachs confirms it.${held ? ' Their money is held and reaches us only after delivery.' : ''}${v.shop.checked_at ? ' Ahia has checked who runs this shop.' : ''}${v.shop.pickup && v.shop.place ? ' They can also come and see it at the shop.' : ''} Promise nothing else.`);
  }
  return lines.length ? `\nRIGHT NOW\n${lines.join('\n')}\n` : '';
}
