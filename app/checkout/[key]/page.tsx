import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CheckoutPage } from '@/components/shop/checkout';
import { payNames } from '@/lib/bachs';
import { checkoutOf } from '@/lib/checkout';

/** One buyer's order. It must never be found by a search, or told to another site. */
export const metadata: Metadata = { title: 'Check out', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const [c, names] = await Promise.all([checkoutOf((await params).key), payNames()]);
  if (!c) notFound();
  return <CheckoutPage key={c.key} first={c} names={names} />;
}
