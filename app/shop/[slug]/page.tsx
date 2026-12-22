import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { ShopPage } from '@/components/shop/shop-page';
import { DemoShop } from '@/components/shop/storefront';
import { publicShop } from '@/lib/public-shop';
import { DEMO_SHOP } from '@/lib/shops';

type Props = { params: Promise<{ slug: string }> };
const find = cache(publicShop);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const shop = slug === DEMO_SHOP.slug ? DEMO_SHOP : await find(slug);
  return shop ? { title: shop.name, description: shop.line } : {};
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  if (slug === DEMO_SHOP.slug) return <DemoShop shop={DEMO_SHOP} />;
  const shop = await find(slug);
  if (!shop) notFound();
  return <ShopPage shop={shop} />;
}
