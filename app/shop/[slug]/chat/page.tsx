import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SampleChat } from '@/components/shop/sample-chat';
import { isSample } from '@/lib/sample';
import { DEMO_SHOP } from '@/lib/shops';

export const metadata: Metadata = { title: `Chat with ${DEMO_SHOP.name}` };

/** Only the demo shop has a chat on the site. A real shop's buyers go to the app its owner chose. */
export default async function ChatPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ item?: string }> }) {
  if ((await params).slug !== DEMO_SHOP.slug) notFound();
  const { item } = await searchParams;
  const key = isSample(item) ? item : 'slippers';
  return <SampleChat key={key} item={key} />;
}
