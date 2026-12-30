import { naira } from './money';

/** `amount` is what the account takes: the price and the payment charge. Accounts made before buyers paid the charge have none. */
export type Bank = { bank_name: string; account_number: string; account_name: string; amount?: number };
/** `bank` is an account for this order alone. `url` leads to card, OPay and the other ways to pay, at the plain price. */
export type Ways = { bank: Bank | null; url: string | null; /** A card page that also keeps the card for next time. Only for those who have none yet. */ save?: string };
/** A card that Bachs keeps for this buyer. This is all that we know of it. */
export type Card = { brand: string; last4: string };
export type ToPay = { total: number; area: string; address: string; phone: string; until: string; lines: { name: string; size: string; quantity: number }[] };

/** The whole order, once, written from the records and never by the model. A wrong size or address shows here, before any money moves. */
export function payText(o: ToPay, bank: Bank | null, save = false) {
  const due = bank?.amount ?? o.total;
  const why = due > o.total ? `That is ${naira(o.total)} and a ${naira(due - o.total)} payment charge. ` : '';
  const pay = bank ? `Transfer ${naira(due)} to\n${bank.bank_name}\n${bank.account_number}\n${bank.account_name}\n\n${why}This account is only for this order, until ${o.until}.` : `${naira(o.total)} in all.`;
  return `${goodsText(o)}\n\n${pay} Something to change? Just say so.${save ? '\n\nSave your card with Bachs, and next time you pay by just saying yes here.' : ''}`;
}
function goodsText(o: ToPay) {
  const goods = o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} x ` : ''}${l.name}${l.size === 'one' ? '' : `, size ${l.size}`}`).join('\n');
  const where = o.area === 'Pickup' ? 'You pick it up.' : `To ${[o.address || o.area, o.phone].filter(Boolean).join(', ')}.`;
  return `${goods}\n${where}`;
}
export const otherWays = (bank: Bank | null, total: number) => (bank ? 'Card, OPay or another way' : `Pay ${naira(total)}`);

export const SAVE_CARD = 'Card, and save it for next time';
export const cardName = (c: Card) => [c.brand ? c.brand[0].toUpperCase() + c.brand.slice(1) : 'card', c.last4 && `ending ${c.last4}`].filter(Boolean).join(' ');
/** What a yes will do: this order, this much, from this card. */
export const yesText = (o: ToPay, c: Card) => `${goodsText(o)}\n\nSay yes and we take ${naira(o.total)} from your ${cardName(c)}. Something to change? Just say so.`;
export const savedText = (c: Card) => `Your ${cardName(c)} is saved with Bachs. Next time, just say yes here to pay. To take it off, say “remove my card”.`;

/** How an order was paid, for the seller. */
export const paidBy = (method: string | null) =>
  !method ? '' : method === 'NGN_BANK_TRANSFER' ? 'bank transfer' : method === 'NGN_OPAY' ? 'OPay' : method === 'CRYPTO' ? 'crypto'
  : method === 'USD_CARD' ? 'international card' : method.endsWith('_CARD') ? 'card' : method.startsWith('MOMO_') ? 'mobile money' : '';
