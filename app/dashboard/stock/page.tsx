import Link from 'next/link';
import { Icon } from '@/components/icons';
import { DashPage } from '@/components/dash/page';
import { Empty } from '@/components/dash/parts';
import { naira } from '@/lib/money';
import { myShop } from '@/lib/my-shop';
import { itemsOf } from '@/lib/shop-data';
import { changeCount } from '../actions';

export default async function StockPage() {
  const shop = await myShop();
  const items = await itemsOf(shop.id);
  return (
    <DashPage title="Stock" sub="What finishes here stops selling everywhere.">
      <div className="between"><b>{items.length} {items.length === 1 ? 'item' : 'items'}</b><Link className="btn" href="/dashboard/stock/new">Add an item <Icon name="plus" /></Link></div>
      <div className="wall">
        {items.map((i) => (
          <article className="card" key={i.id}>
            <Link href={`/dashboard/stock/${i.id}`} aria-label={`Edit ${i.name}`} style={{ overflow: 'hidden' }}>
              {i.photo ? <img className="photo" src={i.photo} alt="" /> : <span className="photo"><Icon name="cam" size={34} /></span>}
            </Link>
            <div className="in">
              <div className="between"><Link href={`/dashboard/stock/${i.id}`}><b>{i.name}</b></Link><b>{naira(i.price)}</b></div>
              <p className="muted">Lowest {naira(i.lowest)}</p>
              <div className="counts">
                {i.sizes.map((s) => (
                  <form action={changeCount} className={`count ${s.left ? '' : 'out'}`} key={s.size}>
                    <input type="hidden" name="id" value={i.id} /><input type="hidden" name="size" value={s.size} />
                    <span>{s.size === 'one' ? 'In stock' : `Size ${s.size}`}</span>
                    <button name="by" value="-1" disabled={!s.left} aria-label={`One less, ${i.name} ${s.size}`}><Icon name="minus" size={18} /></button>
                    <b>{s.left}</b>
                    <button name="by" value="1" aria-label={`One more, ${i.name} ${s.size}`}><Icon name="plus" size={18} /></button>
                  </form>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>
      {!items.length && <Empty>Your shelf is empty. Add something to sell.</Empty>}
    </DashPage>
  );
}
