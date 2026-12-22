import Link from 'next/link';
import { AppIcon, Icon } from '@/components/icons';
import { APP_NAMES } from '@/lib/chats';
import { naira } from '@/lib/money';
import { chatLink, type PublicShop } from '@/lib/public-shop';
import { COLOURS } from '@/lib/shops';
import '@/components/item.css';
import './storefront.css';

const STEPS = [100, 72, 46, 22, 0, 0];

/** A seller's own page. Every button leaves for the chat app the seller chose. */
export function ShopPage({ shop }: { shop: PublicShop }) {
  const c = COLOURS[shop.colour];
  const cover = shop.items.find((i) => i.photo)?.photo;
  return (
    <main className="storefront real-shop" style={{ '--sc': c.main, '--sd': c.deep } as React.CSSProperties}>
      <div className="hero-shop">
        {cover && <img src={cover} alt="" />}
        <div className="hero-text">
          <h1>{shop.name}</h1>
          {shop.line && <p>{shop.line}</p>}
          {shop.closed
            ? <p><b>We are closed for now. Please come back soon.</b></p>
            : <a className="btn white" href={chatLink(shop.app, shop.handle, `Hi ${shop.name}`)}><AppIcon app={shop.app} />Chat on {APP_NAMES[shop.app]}</a>}
        </div>
        <div className="edge" aria-hidden="true">{STEPS.map((h, i) => <i key={i} style={{ '--h': h } as React.CSSProperties} />)}</div>
      </div>
      <div className="wares">
        {shop.items.map((i) => (
          <article key={i.id} className={`item ${i.left === 'none' ? 'gone' : ''}`}>
            <div className="pad">{i.photo ? <img className="shot" src={i.photo} alt={i.name} loading="lazy" /> : <Icon name="box" size={48} />}</div>
            <div className="about">
              <b>{i.name}</b>
              <div className="price">{naira(i.price)}</div>
              <div className="left">{i.left === 'none' ? 'Finished for now' : i.sizes.length ? `Sizes ${i.sizes.join(', ')}` : i.left === 'last' ? 'Last one' : 'In stock'}</div>
              {!shop.closed && i.left !== 'none' && <a className="btn" href={chatLink(shop.app, shop.handle, `Hi, I want the ${i.name} (${naira(i.price)}).`)}>Ask or buy</a>}
            </div>
          </article>
        ))}
      </div>
      <footer className="made"><Link href="/">Made with Ahia</Link></footer>
    </main>
  );
}
