import Link from 'next/link';
import { Icon, Mark } from '@/components/icons';
import { naira } from '@/lib/money';
import { COLOURS, type Shop } from '@/lib/shops';
import './storefront.css';

export type Ware = { id: string; name: string; price: number; photo: string | null; note: string; href: string | null };
type Props = { shop: Shop; status: string; wares: Ware[]; how?: React.ReactNode; bar?: React.ReactNode };

/** What every shop looks like to a buyer: the sign, the goods with their price cards, and one place to ask. */
export function ShopFront({ shop, status, wares, how, bar }: Props) {
  const c = COLOURS[shop.colour];
  return (
    <div className="storefront" style={{ '--sc': c.main, '--sd': c.deep } as React.CSSProperties}>
      <header className="front"><div className="wrap"><h1>{shop.name}</h1><div>{shop.line && <p>{shop.line}</p>}<p><b>{status}</b></p></div></div></header>
      <main className="wrap">
        <ul className={`wares ${wares.length === 4 ? 'four' : ''} ${wares.length < 3 ? 'few' : ''}`}>{wares.map((w) => <li key={w.id} className={w.href ? '' : 'gone'}><Good w={w} /></li>)}</ul>
        {!wares.length && <p className="bare">The goods are on their way. Ask for what you want.</p>}
        {how}
        <p className="by"><Link className="logo" href="/"><Mark />Ahia</Link><span>keeps this shop running</span></p>
      </main>
      {bar && <div className="bar"><div className="wrap">{bar}</div></div>}
    </div>
  );
}

function Good({ w }: { w: Ware }) {
  const body = (
    <>
      <span className="pic">{w.photo ? <img src={w.photo} alt={w.name} loading="lazy" /> : <Icon name="box" size={48} />}</span>
      <span className="price-card lands"><b>{naira(w.price)}</b><span>{w.name}<br />{w.note}</span></span>
    </>
  );
  if (!w.href) return <div>{body}</div>;
  return w.href.startsWith('/') ? <Link href={w.href}>{body}</Link> : <a href={w.href}>{body}</a>;
}
