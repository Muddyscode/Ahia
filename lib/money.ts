export const naira = (n: number) => '₦' + Math.round(n).toLocaleString('en-NG');

const FEE = { share: 0.02, least: 100, most: 5_000 };
/** Bachs, naira bank transfer: 1.5%, never more than ₦2,000. */
const CHARGE = { share: 0.015, most: 2_000 };

/** Ahia's part comes from the goods, not the delivery. */
export const ahiaFee = (goods: number) => Math.min(FEE.most, Math.max(FEE.least, Math.round(goods * FEE.share)));
/**
 * What a buyer transfers so that the whole price is left once Bachs has taken its part. In whole naira, because an
 * account takes only the exact amount and nobody should have to type kobo.
 */
export const toTransfer = (price: number) => Math.min(price + CHARGE.most, Math.ceil(price / (1 - CHARGE.share)));

/** Reads what a person types for money: "20,000", "₦20000", "20k". Returns null when it is not a price. */
export function readMoney(text: string): number | null {
  const m = text.trim().toLowerCase().replace(/[₦,\s]/g, '').match(/^(\d+(?:\.\d+)?)(k?)$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isInteger(n) && n <= 50_000_000 ? n : null;
}
