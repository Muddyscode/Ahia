import type { Area } from './shop-data';

/** How often a month a buyer may bargain over delivery in one shop. Every offer is one chance. */
export const CHANCES = 3;
/** More chances for a buyer who has used theirs up. Michael wants this "for now": `on: false` takes it away everywhere. */
export const PLAN = { on: true, price: 500, extra: 10, days: 30 };

/** An area as one buyer sees it: `charge` is what they pay now, and `full` is what everybody pays. */
export type BuyerArea = Area & { full: number };
/** `plan`: more chances can be offered, have been offered and may be taken, or are paid for. */
export type Chances = { used: number; extra: number; plan: 'can' | 'offered' | 'paid' | null };

/** What a buyer has won stays theirs until the month ends. A charge or a lowest that moves since then still counts. */
export const areaFor = (a: Area, won?: number): BuyerArea =>
  ({ ...a, full: a.charge, charge: won === undefined ? a.charge : Math.min(a.charge, Math.max(a.lowest ?? a.charge, won)) });

const STEPS = [0.4, 0.75, 1];
/** The charge comes down in steps, and only the third chance reaches the least the rider takes. Paid chances go there at once. */
export function deliveryLow(a: BuyerArea, c: Chances): number {
  const least = a.lowest ?? a.full;
  const at = (step: number) => (step >= STEPS.length - 1 ? least : Math.max(least, Math.ceil((a.full - (a.full - least) * STEPS[step]) / 50) * 50));
  for (let step = c.used >= CHANCES ? STEPS.length - 1 : c.used; step < STEPS.length; step++) if (at(step) < a.charge) return at(step);
  return a.charge;
}
export const chancesLeft = (c: Chances) => Math.max(0, CHANCES - c.used) + c.extra;
/** Nobody may pay for chances that cannot bring the price down. */
export const planHelps = (a: BuyerArea, c: Chances) => c.plan === 'can' && chancesLeft(c) === 0 && (a.lowest ?? a.full) < a.charge;

/** What buyers from elsewhere hear when the seller has written nothing. The same words stand in db/001. */
export const NOT_YET = 'We do not deliver there yet.';
