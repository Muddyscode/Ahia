export type OrderStatus = 'waiting' | 'paid' | 'packed' | 'on_the_way' | 'delivered' | 'refund_asked' | 'refunded' | 'cancelled';

export const STATUS_NAMES: Record<OrderStatus, string> = {
  waiting: 'Not paid', paid: 'Pack now', packed: 'Packed', on_the_way: 'On the way', delivered: 'Delivered',
  refund_asked: 'Refund asked', refunded: 'Refunded', cancelled: 'Cancelled',
};

/** What may follow what. Nothing leaves 'waiting' here: only a confirmed payment does that. */
const NEXT: Partial<Record<OrderStatus, OrderStatus[]>> = {
  paid: ['packed', 'refund_asked'],
  packed: ['on_the_way', 'refund_asked'],
  on_the_way: ['delivered', 'refund_asked'],
  delivered: ['refund_asked'],
  refund_asked: ['refunded', 'delivered'],
};
/** The statuses an order may be in just before it moves to `to`. */
export const before = (to: OrderStatus) => (Object.keys(NEXT) as OrderStatus[]).filter((from) => NEXT[from]!.includes(to));
/** What goes back to the buyer. When they refused it at the door themselves, the rider keeps the delivery money. */
export const refundOf = (o: { goods_total: number; delivery: number; refused?: 'buyer' | 'shop' | null }) => o.goods_total + (o.refused === 'buyer' ? 0 : o.delivery);
/** Orders whose money came in and stayed in. */
export const COUNTED: OrderStatus[] = ['paid', 'packed', 'on_the_way', 'delivered', 'refund_asked'];
