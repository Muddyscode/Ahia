import { naira } from './money';

/** `amount` is what the account takes: the price and the payment charge. Accounts made before buyers paid the charge have none. */
export type Bank = { bank_name: string; account_number: string; account_name: string; amount?: number };
/** `bank` is an account for this order alone. `url` leads to card, OPay and the other ways to pay, where Bachs adds the charge of each. */
export type Ways = { bank: Bank | null; url: string | null };
export type ToPay = { total: number; area: string; address: string; phone: string; until: string; lines: { name: string; size: string; quantity: number }[] };

/** The whole order, once, written from the records and never by the model. A wrong size or address shows here, before any money moves. */
export function payText(o: ToPay, ways: Ways | null) {
  const bank = ways?.bank;
  const goods = o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} x ` : ''}${l.name}${l.size === 'one' ? '' : `, size ${l.size}`}`).join('\n');
  const where = o.area === 'Pickup' ? 'You pick it up.' : `To ${[o.address || o.area, o.phone].filter(Boolean).join(', ')}.`;
  const due = bank?.amount ?? o.total;
  const why = due > o.total ? `That is ${naira(o.total)} and a ${naira(due - o.total)} payment charge. ` : '';
  const pay = bank ? `Transfer ${naira(due)} to\n${bank.bank_name}\n${bank.account_number}\n${bank.account_name}\n\n${why}This account is only for this order, until ${o.until}.`
    : ways ? `${naira(o.total)}, plus the payment charge.` : `${naira(o.total)} in all.`;
  return `${goods}\n${where}\n\n${pay} Something to change? Just say so.`;
}
/** The amount is left out where Bachs still has to add its charge, so that no button names a price that then goes up. */
export const otherWays = (ways: Ways | null, total: number) => (ways?.bank ? 'Card, OPay or another way' : ways ? 'Choose how to pay' : `Pay ${naira(total)}`);

/** How an order was paid, for the seller. */
export const paidBy = (method: string | null) =>
  !method ? '' : method === 'NGN_BANK_TRANSFER' ? 'bank transfer' : method === 'NGN_OPAY' ? 'OPay' : method === 'CRYPTO' ? 'crypto'
  : method === 'USD_CARD' ? 'international card' : method.endsWith('_CARD') ? 'card' : method.startsWith('MOMO_') ? 'mobile money' : '';
