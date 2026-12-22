import Link from 'next/link';
import { DashPage } from '@/components/dash/page';
import { Empty, OrderLine, Steps } from '@/components/dash/parts';
import type { OrderStatus } from '@/lib/orders';
import { myShop } from '@/lib/my-shop';
import { ordersOf } from '@/lib/shop-data';

const FILTERS: [string, string, OrderStatus[] | null][] = [
  ['all', 'All', null],
  ['pack', 'To pack', ['paid']],
  ['way', 'On the way', ['packed', 'on_the_way']],
  ['done', 'Done', ['delivered', 'refunded']],
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const shop = await myShop();
  const orders = await ordersOf(shop.id);
  const { show } = await searchParams;
  const [key, , statuses] = FILTERS.find((f) => f[0] === show) ?? FILTERS[0];
  const shown = statuses ? orders.filter((o) => statuses.includes(o.status)) : orders;
  const count = (...s: OrderStatus[]) => String(orders.filter((o) => s.includes(o.status)).length);
  const pack = Number(count('paid'));

  return (
    <DashPage title="Orders" sub={pack ? `${pack} ${pack === 1 ? 'parcel is' : 'parcels are'} waiting for you.` : 'Nothing to pack right now.'}>
      <Steps steps={[
        { big: count('paid'), small: 'To pack', tone: 'y' },
        { big: count('packed', 'on_the_way'), small: 'On the way' },
        { big: count('delivered'), small: 'Delivered' },
        { big: count('refund_asked'), small: 'Asked for a refund', tone: 'r' },
      ]} />
      <section className="card">
        <nav className="acts" aria-label="Show">
          {FILTERS.map(([k, name]) => <Link key={k} className={`btn small ${k === key ? 'strong' : 'soft'}`} href={`/dashboard/orders?show=${k}`} aria-current={k === key ? 'true' : undefined}>{name}</Link>)}
        </nav>
        <div className="rows" style={{ marginTop: 10 }}>{shown.map((o) => <OrderLine key={o.id} order={o} />)}</div>
        {!shown.length && <Empty>No orders here yet.</Empty>}
      </section>
    </DashPage>
  );
}
