/** The demo shop's shelf. Real shops will come from the database. */
export const GOODS = {
  shoe: { name: 'White sneakers', price: '₦20,000', left: '2 pairs left in 43', still: 1 },
  phone: { name: 'Phone, 128 GB', price: '₦185,000', left: '3 left', still: 7 },
  headphones: { name: 'Headphones', price: '₦32,000', left: '5 left', still: 1 },
  glasses: { name: 'Sunglasses', price: '₦15,000', left: '4 left', still: 1 },
} as const;
export type GoodsKey = keyof typeof GOODS;
export const GOODS_KEYS = Object.keys(GOODS) as GoodsKey[];
export const stillOf = (k: GoodsKey) => `/img/turn/${k}-${GOODS[k].still}.webp`;
