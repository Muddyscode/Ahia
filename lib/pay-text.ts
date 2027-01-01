import { naira } from './money';

/** `amount` is what the account takes: the price and the payment charge. Accounts made before buyers paid the charge have none. */
export type Bank = { bank_name: string; account_number: string; account_name: string; amount?: number };
/** `bank` is an account for this order alone. `url` leads to card, OPay and the other ways to pay, at the plain price. */
export type Ways = { bank: Bank | null; url: string | null };
export type ToPay = { total: number; goods: number; delivery: number; area: string; address: string; phone: string; until: string; lines: { name: string; size: string; quantity: number }[]; /** Opens the checkout page, where everything but the goods is settled. */ key?: string | null };

/** The whole order, once, written from the records and never by the model. A wrong size or address shows here, before any money moves. */
export function payText(o: ToPay, bank: Bank | null) {
  const goods = o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} x ` : ''}${l.name}${l.size === 'one' ? '' : `, size ${l.size}`}`).join('\n');
  const where = o.area === 'Pickup' ? `You pick it up${o.address ? ` at ${o.address}` : ''}.` : `To ${[o.address || o.area, o.phone].filter(Boolean).join(', ')}.`;
  // The buyer agreed to delivery by itself, so they see what it costs by itself, and then one total.
  const parts = o.delivery > 0 ? `\n\nGoods ${naira(o.goods)}\nDelivery ${naira(o.delivery)}` : '';
  const due = bank?.amount ?? o.total;
  const why = due > o.total ? `That is ${naira(o.total)} and a ${naira(due - o.total)} payment charge. ` : '';
  const pay = bank ? `Transfer ${naira(due)} to\n${bank.bank_name}\n${bank.account_number}\n${bank.account_name}\n\n${why}This account is only for this order, until ${o.until}.` : `${naira(o.total)} in all.`;
  return `${goods}\n${where}${parts}\n\n${pay} Something to change? Just say so.`;
}
/** The same, when the buyer still has to choose how they get it. The money and the address are on the next page. */
export const checkoutText = (o: ToPay) => `${o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} x ` : ''}${l.name}${l.size === 'one' ? '' : `, size ${l.size}`}`).join('\n')}\n${naira(o.goods)}\n\nWe keep this for you until ${o.until}.`;
export const otherWays = (bank: Bank | null, total: number) => (bank ? 'Card, OPay or another way' : `Pay ${naira(total)}`);

/** How an order was paid, for the seller. */
export const paidBy = (method: string | null) =>
  !method ? '' : method === 'NGN_BANK_TRANSFER' ? 'bank transfer' : method === 'NGN_OPAY' ? 'OPay' : method === 'CRYPTO' ? 'crypto'
  : method === 'USD_CARD' ? 'international card' : method.endsWith('_CARD') ? 'card' : method.startsWith('MOMO_') ? 'mobile money' : '';
