import type { Area } from './shop-data';

/** A chance is one delivery at the rider's lowest price. Every buyer has this many a month, and then pays the normal price. */
export const CHANCES = 3;
/** Whether a buyer has those chances in each shop, or once for all of Ahia. Michael decides; change only this word. */
export const CHANCES_IN: 'shop' | 'ahia' = 'shop' as 'shop' | 'ahia';
/** The subscription: `total` chances a month in all, with the free ones counted in. Michael wants this "for now": `on: false` takes it away everywhere. He decides the price. */
export const PLAN = { on: true, price: 1500, total: 10, days: 30 };

/** `used`: free ones in this shop this month. `month`: every chance this month, in any shop. `extra`: what is left of a paid plan. `plan`: more chances can be offered, have been offered and may be taken, or are paid for. */
export type Chances = { used: number; month: number; extra: number; plan: 'can' | 'offered' | 'paid' | null };

/** What a chance brings the delivery down to, or null when it brings nothing. */
export const lowOf = (a: Pick<Area, 'charge' | 'lowest'>) => (a.lowest !== null && a.lowest < a.charge ? a.lowest : null);
export const chancesLeft = (c: Chances) => {
  const free = Math.max(0, CHANCES - c.used);
  return c.plan === 'paid' ? Math.max(0, Math.min(free + c.extra, PLAN.total - c.month)) : free;
};
/** How many more a buyer gets who pays now, so that the month comes to `total` and no more. */
export const planAdds = (c: Chances) => Math.max(0, PLAN.total - Math.max(CHANCES, c.month));
/** What this buyer may pay with a chance, now. */
export const withChance = (a: Area, c: Chances) => (chancesLeft(c) ? lowOf(a) : null);
/** Nobody may pay for chances that cannot bring the price down, or that would save them less than they cost. */
export const planHelps = (a: Area, c: Chances) => c.plan === 'can' && worthIt(a, c);
/** Michael still has to keep or drop this rule. To drop it, take out the last part, from the second &&. */
export const worthIt = (a: Area, c: Chances) => chancesLeft(c) === 0 && lowOf(a) !== null && planAdds(c) * (a.charge - (lowOf(a) ?? a.charge)) > PLAN.price;

/** Whether the delivery switch on the checkout page is on before the buyer touches it. Michael has not decided; change only this word. */
export const DELIVERY_STARTS_ON: boolean = false;

/** What buyers from elsewhere hear when the seller has written nothing. The same words stand in db/001. */
export const NOT_YET = 'We do not deliver there yet.';

/** The 36 states and the capital. */
export const STATES = ['Abia', 'Abuja (FCT)', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'];
