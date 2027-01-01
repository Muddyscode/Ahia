import type { Area } from './shop-data';

/** A chance is one delivery at the rider's lowest price. Every buyer has this many a month, and then pays the normal price. */
export const CHANCES = 3;
/** Whether a buyer has those chances in each shop, or once for all of Ahia. Michael decides; change only this word. */
export const CHANCES_IN: 'shop' | 'ahia' = 'shop' as 'shop' | 'ahia';
/** More chances for a buyer who has used theirs up. Michael wants this "for now": `on: false` takes it away everywhere. He decides the price. */
export const PLAN = { on: true, price: 1500, extra: 10, days: 30 };

/** `plan`: more chances can be offered, have been offered and may be taken, or are paid for. */
export type Chances = { used: number; extra: number; plan: 'can' | 'offered' | 'paid' | null };

/** What a chance brings the delivery down to, or null when it brings nothing. */
export const lowOf = (a: Pick<Area, 'charge' | 'lowest'>) => (a.lowest !== null && a.lowest < a.charge ? a.lowest : null);
export const chancesLeft = (c: Chances) => Math.max(0, CHANCES - c.used) + c.extra;
/** What this buyer may pay with a chance, now. */
export const withChance = (a: Area, c: Chances) => (chancesLeft(c) ? lowOf(a) : null);
/** Nobody may pay for chances that cannot bring the price down. */
export const planHelps = (a: Area, c: Chances) => c.plan === 'can' && chancesLeft(c) === 0 && lowOf(a) !== null;

/** What buyers from elsewhere hear when the seller has written nothing. The same words stand in db/001. */
export const NOT_YET = 'We do not deliver there yet.';

/** The 36 states and the capital. */
export const STATES = ['Abia', 'Abuja (FCT)', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'];
