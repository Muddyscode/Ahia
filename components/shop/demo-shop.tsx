import Link from 'next/link';
import { Icon } from '@/components/icons';
import { SAMPLE, SAMPLE_KEYS } from '@/lib/sample';
import type { Shop } from '@/lib/shops';
import { ShopFront } from './front';

const HOW = [
  ['Price it', 'Say what you want to pay. You’ll get a straight answer.'],
  ['Tap for delivery', 'See the price before you pay, or pick it up yourself.'],
  ['Pay once', 'Goods and delivery together, by card, transfer, USDT or USDC.'],
];

export function DemoShop({ shop }: { shop: Shop }) {
  const chat = `/shop/${shop.slug}/chat`;
  return (
    <ShopFront
      shop={shop}
      status="Open now. You’ll get an answer straight away."
      wares={SAMPLE_KEYS.map((k) => ({ id: k, ...SAMPLE[k], href: `${chat}?item=${k}` }))}
      how={<section className="calm"><h2>Buy it the way you buy in the market.</h2><ol>{HOW.map(([h, t]) => <li key={h}><h3>{h}</h3><p>{t}</p></li>)}</ol></section>}
      bar={<Link className="ask-bar" href={chat}><span>Ask {shop.name} anything</span><i><Icon name="arrow" /></i></Link>}
    />
  );
}
