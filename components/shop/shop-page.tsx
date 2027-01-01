import { AppIcon, Icon } from '@/components/icons';
import { APP_NAMES } from '@/lib/chats';
import { naira } from '@/lib/money';
import { chatLink, type PublicShop } from '@/lib/public-shop';
import { ShopFront } from './front';

/** A seller's own page. Every tap leaves for the chat app the seller chose, with the item already named. */
export function ShopPage({ shop }: { shop: PublicShop }) {
  return (
    <ShopFront
      shop={shop}
      status={shop.closed ? 'We are closed for now. Please come back soon.' : 'Open now. Tap what you like to ask or buy.'}
      wares={shop.items.map((i) => ({
        id: i.id, name: i.name, price: i.price, photo: i.photo,
        note: i.left === 'none' ? 'Finished for now' : i.sizes.length ? `${i.sizes.length === 1 ? 'Size' : 'Sizes'} ${i.sizes.join(', ')}` : i.left === 'last' ? 'Last one' : 'In stock',
        href: shop.closed || i.left === 'none' ? null : chatLink(shop, `Hi, I want the ${i.name} (${naira(i.price)}).`, i.id),
      }))}
      bar={!shop.closed && <a className="btn" href={chatLink(shop, `Hi ${shop.name}`)}><AppIcon app={shop.app} />Chat on {APP_NAMES[shop.app]} <Icon name="arrow" /></a>}
    />
  );
}
