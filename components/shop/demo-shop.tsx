import Link from 'next/link';
import { Icon } from '@/components/icons';
import { SAMPLE, SAMPLE_KEYS } from '@/lib/sample';
import type { Shop } from '@/lib/shops';
import { ShopFront } from './front';

export function DemoShop({ shop }: { shop: Shop }) {
  const chat = `/shop/${shop.slug}/chat`;
  return (
    <ShopFront
      shop={shop}
      status="Open now. Tap what you like."
      wares={SAMPLE_KEYS.map((k) => ({ id: k, ...SAMPLE[k], href: `${chat}?item=${k}` }))}
      bar={<Link className="ask-bar" href={chat}><span>Ask {shop.name} anything</span><i><Icon name="arrow" /></i></Link>}
    />
  );
}
