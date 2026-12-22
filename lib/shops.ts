import type { AppKey } from '@/components/icons';

/** The six colours a seller may pick. White text stays readable on every one of them. */
export const COLOURS = {
  red: { name: 'Red', main: '#B5231B', deep: '#5E0E0B' },
  blue: { name: 'Blue', main: '#1D4DB8', deep: '#0C2563' },
  pine: { name: 'Pine', main: '#14694A', deep: '#08382A' },
  wine: { name: 'Wine', main: '#8E1F4F', deep: '#4B0D29' },
  ochre: { name: 'Ochre', main: '#8C5A00', deep: '#4E3200' },
  ink: { name: 'Graphite', main: '#3A3D44', deep: '#17181B' },
} as const;
export type Colour = keyof typeof COLOURS;

export type Shop = { slug: string; name: string; line: string; colour: Colour; chat: AppKey; demo: boolean };

const SHOPS: Shop[] = [
  { slug: 'ziva-wears', name: 'Ziva Wears', line: 'Shoes and gadgets from Surulere. Ask for anything, any hour.', colour: 'red', chat: 'wa', demo: true },
];

/** Asynchronous already, so the page will not change when shops move to the database. */
export async function findShop(slug: string): Promise<Shop | null> {
  return SHOPS.find((s) => s.slug === slug) ?? null;
}
