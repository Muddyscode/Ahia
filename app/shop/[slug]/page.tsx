import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Storefront } from '@/components/shop/storefront';
import { findShop } from '@/lib/shops';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const shop = await findShop((await params).slug);
  return shop ? { title: shop.name, description: shop.line } : {};
}

export default async function ShopPage({ params }: Props) {
  const shop = await findShop((await params).slug);
  if (!shop) notFound();
  return <Storefront shop={shop} />;
}
